/**
 * What happens when things go wrong around money: a lost answer from the
 * card company, the same request arriving twice, a refund that fails.
 * Square is played by a stand-in that remembers what it was sent.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newPie } from "@/lib/order";
import { registerCustomer } from "./auth";
import type { Sql } from "./db";
import {
  cancelByCustomer,
  cancelByStaff,
  claimOrder,
  editStaffOrder,
  getCustomerOrder,
  getStaffOrder,
  listCustomerOrders,
  loadDay,
  placeInPersonOrder,
  placeOnlineOrder,
  refundOrder,
  setItemStage,
  settleHeldOrders,
  type Actor,
  type OnlineOrderInput,
} from "./orders";
import { paymentMode, PRACTICE_CARD_OK } from "./payments";
import { at, closeTestDb, FRIDAY, openAt, SATURDAY, testDb, testTableKey } from "./testing";

let sql: Sql;
let counter = 0;
const admin: Actor = { name: "Bob", role: "admin" };
const employee: Actor = { name: "Kitchen", role: "employee" };

function online(changes: Partial<OnlineOrderInput> = {}): OnlineOrderInput {
  counter += 1;
  return {
    items: [newPie("large")],
    date: FRIDAY,
    block: at(19, 30),
    name: "Pat Jones",
    phone: "609-555-0100",
    email: "pat@example.com",
    tipCents: 0,
    sourceId: `practice:${PRACTICE_CARD_OK}`,
    idempotencyKey: `safety-checkout-key-${String(counter).padStart(8, "0")}`,
    origin: "https://example.test",
    ...changes,
  };
}

interface Payment {
  id: string;
  key: string;
  status: string;
  reference_id: string;
  order_id: string;
  amount: number;
  tip: number;
  total_money: { amount: number; currency: string };
}

/** A stand-in for Square's test system. */
function pretendSquare() {
  const state = {
    payments: [] as Payment[],
    refunds: [] as { key: string; payment_id: string; amount: number }[],
    /** Orders made in Square, and the ones closed again after a refused card. */
    orders: [] as string[],
    cancelledOrders: [] as string[],
    keys: [] as string[],
    hosts: new Set<string>(),
    /** Take this many payments and then drop the answer, as a lost connection would. */
    loseAnswers: 0,
    /** Do not even receive payments. */
    down: false,
    declined: false,
    refundsDown: false,
    paymentStatus: "COMPLETED",
    refundStatus: "PENDING",
    beforeCharge: undefined as (() => Promise<void>) | undefined,
    beforeRefund: undefined as (() => Promise<void>) | undefined,
    loseRefundAnswer: false,
    lookup: undefined as (() => Response | Promise<Response>) | undefined,
  };
  vi.stubEnv("SQUARE_ACCESS_TOKEN", "test-token");
  vi.stubEnv("SQUARE_APPLICATION_ID", "sandbox-app");
  vi.stubEnv("SQUARE_LOCATION_ID", "LOC1");
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const address = new URL(url);
    state.hosts.add(address.host);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (body?.idempotency_key) state.keys.push(body.idempotency_key);
    if (address.pathname === "/v2/orders") {
      const total = body.order.line_items.reduce((sum: number, line: { base_price_money: { amount: number } }) => sum + line.base_price_money.amount, 0);
      const id = `ORD-${body.idempotency_key.slice(0, 6)}`;
      if (!state.orders.includes(id)) state.orders.push(id);
      return json({ order: { id, version: 1, total_money: { amount: total } } });
    }
    if (address.pathname.startsWith("/v2/orders/") && init.method === "PUT") {
      const id = address.pathname.split("/").pop()!;
      if (body.order.state === "CANCELED" && body.order.version === 1 && !state.cancelledOrders.includes(id)) state.cancelledOrders.push(id);
      return json({ order: { id, version: 2, state: body.order.state } });
    }
    if (address.pathname === "/v2/payments" && init.method === "POST") {
      await state.beforeCharge?.();
      if (state.down) throw new TypeError("fetch failed");
      if (state.declined) return json({ errors: [{ category: "PAYMENT_METHOD_ERROR", code: "GENERIC_DECLINE" }] }, 402);
      let payment = state.payments.find((entry) => entry.key === body.idempotency_key);
      if (!payment) {
        payment = {
          id: `PAY-${state.payments.length + 1}`,
          key: body.idempotency_key,
          status: state.paymentStatus,
          reference_id: body.reference_id,
          order_id: body.order_id,
          amount: body.amount_money.amount,
          tip: body.tip_money?.amount ?? 0,
          total_money: { amount: body.amount_money.amount + (body.tip_money?.amount ?? 0), currency: "USD" },
        };
        state.payments.push(payment);
      }
      if (state.loseAnswers > 0) {
        state.loseAnswers -= 1;
        throw new TypeError("fetch failed");
      }
      return json({ payment });
    }
    if (address.pathname === "/v2/payments") return state.lookup?.() ?? json({ payments: state.payments });
    if (address.pathname === "/v2/refunds") {
      await state.beforeRefund?.();
      if (state.refundsDown) return json({ errors: [{ category: "API_ERROR", code: "INTERNAL_SERVER_ERROR" }] }, 500);
      if (!state.refunds.some((refund) => refund.key === body.idempotency_key)) {
        state.refunds.push({ key: body.idempotency_key, payment_id: body.payment_id, amount: body.amount_money.amount });
      }
      if (state.loseRefundAnswer) throw new TypeError("fetch failed");
      return json({ refund: { id: "REF-1", status: state.refundStatus, payment_id: body.payment_id, amount_money: body.amount_money } });
    }
    return json({ errors: [{ category: "INVALID_REQUEST_ERROR", code: "NOT_FOUND" }] }, 404);
  });
  return state;
}

const orders = async () => sql<{ code: string; status: string; paid: boolean; refunded_cents: number; square_payment_id: string | null }[]>`
  select code, status, paid, refunded_cents, square_payment_id from orders order by created_at`;

beforeEach(async () => {
  sql = await testDb();
  await openAt(sql, at(17, 0));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(closeTestDb);

describe("paying through Square", () => {
  it("charges the food and the tip once, in Square's test system on the practice site", async () => {
    const square = pretendSquare();
    const placed = await placeOnlineOrder(sql, online({ tipCents: 500, sourceId: "cnon:card-ok" }));
    expect(square.payments).toHaveLength(1);
    expect(square.payments[0]).toMatchObject({ amount: 2800, tip: 500, reference_id: placed.code });
    expect([...square.hosts]).toEqual(["connect.squareupsandbox.com"]);
    // Square refuses keys longer than 45 characters.
    expect(square.keys.every((key) => key.length <= 45)).toBe(true);
    expect((await orders())[0]).toMatchObject({ status: "open", paid: true, square_payment_id: "PAY-1" });
  });

  it("never takes the pretend card on a site set up for real money", () => {
    vi.stubEnv("SQUARE_ACCESS_TOKEN", "live-token");
    vi.stubEnv("SQUARE_ENVIRONMENT", "production");
    expect(paymentMode(true)).toBe("off");
    expect(paymentMode(false)).toBe("square");
    vi.stubEnv("SQUARE_ENVIRONMENT", "");
    expect(paymentMode(false)).toBe("off");
    expect(paymentMode(true)).toBe("square-sandbox");
  });

  it("keeps nothing when the card is declined", async () => {
    const square = pretendSquare();
    square.declined = true;
    await expect(placeOnlineOrder(sql, online({ sourceId: "cnon:card-bad" }))).rejects.toMatchObject({ status: 402 });
    expect(await orders()).toHaveLength(0);
  });
});

describe("when the card company's answer is lost", () => {
  it("holds the order, and the same request sent again finishes it without a second charge", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    const input = online({ sourceId: "cnon:card-ok" });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ status: 502, extra: { retry: true } });
    // The card was charged, the customer was told to press Pay again, and nothing is on the board yet.
    expect(square.payments).toHaveLength(1);
    expect((await orders())[0]).toMatchObject({ status: "pending" });
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(0);

    // A new order arriving in the meantime must not throw the held one away.
    await sql`update orders set created_at = now() - interval '20 minutes' where status = 'pending'`;
    const other = await placeOnlineOrder(sql, online({ sourceId: "cnon:other-card" }));
    expect(other.time).toBe(at(19, 31));
    expect((await orders()).filter((order) => order.status === "pending")).toHaveLength(1);

    // The page tokenises the card afresh for the second press; it is still one charge.
    const placed = await placeOnlineOrder(sql, { ...input, sourceId: "cnon:card-ok-again" });
    expect(placed.time).toBe(at(19, 30));
    expect(square.payments.filter((payment) => payment.reference_id === placed.code)).toHaveLength(1);
    const mine = (await orders()).find((order) => order.code === placed.code);
    expect(mine).toMatchObject({ status: "open", paid: true, square_payment_id: "PAY-1" });
    expect((await getCustomerOrder(sql, placed.code, { token: placed.token })).status).toBe("open");
  });

  it("keeps the original Square keys even if the new card token arrives before the payment is visible", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    const input = online({ sourceId: "cnon:first" });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ extra: { retry: true } });
    square.lookup = () => Response.json({ payments: [] });
    await placeOnlineOrder(sql, { ...input, sourceId: "cnon:fresh" });
    expect(square.orders).toHaveLength(1);
    expect(square.payments).toHaveLength(1);
    expect((await orders())[0]).toMatchObject({ paid: true, square_payment_id: "PAY-1" });
  });

  it("never treats a broken, refused, or incomplete payment search as proof nothing was charged", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    const input = online({ sourceId: "cnon:first" });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ extra: { retry: true } });
    for (const lookup of [
      () => new Response("broken"),
      () => Response.json({ errors: [{ code: "FORBIDDEN" }] }, { status: 403 }),
      () => Response.json({ payments: [], cursor: "more" }),
      () => Response.json({ payments: [{ ...square.payments[0], total_money: { amount: 1, currency: "USD" } }] }),
    ]) {
      square.lookup = lookup;
      await expect(placeOnlineOrder(sql, { ...input, sourceId: "cnon:fresh" })).rejects.toMatchObject({ extra: { retry: true } });
      expect((await orders())[0].status).toBe("pending");
    }
    expect(square.keys).toHaveLength(2);
    square.lookup = undefined;
    await placeOnlineOrder(sql, { ...input, sourceId: "cnon:fresh" });
    expect(square.payments).toHaveLength(1);
  });

  it("keeps a paid ticket even if the email queue rejects its insert", async () => {
    const square = pretendSquare();
    const input = online({ sourceId: "cnon:first" });
    await sql`alter table emails add constraint fail_email check (false)`;
    try {
      const result = await placeOnlineOrder(sql, input);
      expect((await placeOnlineOrder(sql, input)).code).toEqual(result.code);
      expect(await orders()).toMatchObject([{ status: "open", paid: true }]);
      expect(square.payments).toHaveLength(1);
      expect(await sql`select 1 from activity where action = 'could not queue order email'`).toHaveLength(1);
    } finally {
      await sql`alter table emails drop constraint fail_email`;
    }
  });

  it("recovers the original payment if the confirmation transaction fails after the charge", async () => {
    const square = pretendSquare();
    const input = online({ sourceId: "cnon:first" });
    await sql`alter table activity add constraint fail_confirmation check (action <> 'placed an online order')`;
    try {
      await expect(placeOnlineOrder(sql, input)).rejects.toThrow(/fail_confirmation/);
    } finally {
      await sql`alter table activity drop constraint fail_confirmation`;
    }
    expect((await orders())[0].status).toBe("pending");
    await placeOnlineOrder(sql, { ...input, sourceId: "cnon:fresh" });
    expect(square.payments).toHaveLength(1);
    expect((await orders())[0]).toMatchObject({ status: "open", paid: true });
    expect(await sql`select 1 from emails`).toHaveLength(1);
  });

  it("waits for a pending payment to finish instead of charging again or closing the Square order", async () => {
    const square = pretendSquare();
    square.paymentStatus = "PENDING";
    const input = online({ sourceId: "cnon:first" });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ extra: { retry: true } });
    await expect(placeOnlineOrder(sql, { ...input, sourceId: "cnon:fresh" })).rejects.toMatchObject({ extra: { retry: true } });
    expect(square.cancelledOrders).toHaveLength(0);
    expect(square.keys).toHaveLength(2);
    expect((await orders())[0].status).toBe("pending");
    square.payments[0].status = "COMPLETED";
    await placeOnlineOrder(sql, input);
    expect((await orders())[0].status).toBe("open");
  });

  it("preserves an uncertain Square payment if the site loses its Square settings", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    const input = online({ sourceId: "cnon:first" });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ extra: { retry: true } });
    vi.stubEnv("SQUARE_ACCESS_TOKEN", "");
    await expect(placeOnlineOrder(sql, { ...input, sourceId: `practice:${PRACTICE_CARD_OK}` })).rejects.toMatchObject({ status: 409 });
    await sql`update orders set charge_started_at = now() - interval '16 minutes'`;
    expect(await settleHeldOrders(sql)).toBe(0);
    vi.stubEnv("SQUARE_ENVIRONMENT", "production");
    expect(await settleHeldOrders(sql)).toBe(0);
    expect((await orders())[0].status).toBe("pending");
    vi.stubEnv("SQUARE_ENVIRONMENT", "");
    vi.stubEnv("SQUARE_ACCESS_TOKEN", "test-token");
    expect(await settleHeldOrders(sql)).toBe(1);
    expect(square.refunds).toHaveLength(1);
  });

  it("never finishes an uncertain payment for a pickup time that has passed", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    const input = online({ block: at(17, 10) });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ extra: { retry: true } });
    await openAt(sql, at(17, 11));
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("call us"), extra: { wait: true } });
    expect((await orders())[0].status).toBe("pending");
    await sql`update orders set charge_started_at = now() - interval '16 minutes'`;
    expect(await settleHeldOrders(sql)).toBe(1);
    expect(square.refunds).toHaveLength(1);
  });

  it("keeps a retry out once a worker is checking for an abandoned payment", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    const input = online({ sourceId: "cnon:card-ok" });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ extra: { retry: true } });
    await sql`update orders set charge_started_at = now() - interval '16 minutes'`;
    const checking = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    square.lookup = async () => {
      square.lookup = undefined;
      checking.resolve();
      await release.promise;
      return Response.json({ payments: square.payments });
    };
    const worker = settleHeldOrders(sql);
    await checking.promise;
    try {
      await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ status: 409, extra: { wait: true } });
      expect(await settleHeldOrders(sql)).toBe(0);
    } finally {
      release.resolve();
      await worker;
    }
    expect(square.refunds).toHaveLength(1);
    expect(await orders()).toHaveLength(0);
  });

  it("gives the money back when the customer never comes back", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    await expect(placeOnlineOrder(sql, online({ tipCents: 300, sourceId: "cnon:card-ok" }))).rejects.toMatchObject({ status: 502 });

    // Too soon: the customer may still press Pay again.
    expect(await settleHeldOrders(sql)).toBe(0);
    expect(square.refunds).toHaveLength(0);

    await sql`update orders set charge_started_at = now() - interval '16 minutes'`;
    expect(await settleHeldOrders(sql)).toBe(1);
    expect(square.refunds).toEqual([expect.objectContaining({ payment_id: "PAY-1", amount: 3100 })]);
    expect(await orders()).toHaveLength(0);
    const [note] = await sql`select action from activity where action like 'refunded a payment%'`;
    expect(note).toBeTruthy();
  });

  it("lets a hold go quietly when the payment never reached the card company", async () => {
    const square = pretendSquare();
    square.down = true;
    const input = online({ sourceId: "cnon:card-ok" });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ status: 502 });
    expect(square.payments).toHaveLength(0);

    // Back up: the same request goes through as one order and one charge.
    square.down = false;
    const placed = await placeOnlineOrder(sql, input);
    expect(square.payments).toHaveLength(1);
    expect(await orders()).toEqual([expect.objectContaining({ code: placed.code, status: "open" })]);

    // And a hold nobody came back for is simply let go, with nothing to refund.
    square.down = true;
    await expect(placeOnlineOrder(sql, online({ sourceId: "cnon:card-2" }))).rejects.toMatchObject({ status: 502 });
    await sql`update orders set charge_started_at = now() - interval '16 minutes' where status = 'pending'`;
    square.down = false;
    expect(await settleHeldOrders(sql)).toBe(1);
    expect(square.refunds).toHaveLength(0);
    expect(await orders()).toHaveLength(1);
  });
});

describe("the same request arriving twice", () => {
  it("keeps the checkout tied to its original items, pickup time and contact details after a timeout", async () => {
    const square = pretendSquare();
    square.loseAnswers = 1;
    const input = online();
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ extra: { retry: true } });
    for (const change of [{ items: [{ ...newPie("large"), notes: ["Cut in 10"] }] }, { block: at(19, 45) }, { email: "other@example.com" }]) {
      await expect(placeOnlineOrder(sql, { ...input, ...change })).rejects.toMatchObject({ status: 409 });
    }
    expect((await orders())[0].status).toBe("pending");
    expect(await sql`select 1 from emails`).toHaveLength(0);
    await placeOnlineOrder(sql, input);
    expect(square.payments).toHaveLength(1);
  });

  it("blocks a fresh card token while the first payment request is in flight", async () => {
    const square = pretendSquare();
    const input = online({ sourceId: "cnon:first" });
    const charging = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    square.beforeCharge = async () => {
      square.beforeCharge = undefined;
      charging.resolve();
      await release.promise;
    };
    const first = placeOnlineOrder(sql, input);
    await charging.promise;
    try {
      await expect(placeOnlineOrder(sql, { ...input, sourceId: "cnon:fresh" })).rejects.toMatchObject({ status: 409, extra: { wait: true } });
      await sql`update orders set charge_started_at = now() - interval '16 minutes'`;
      expect(await settleHeldOrders(sql)).toBe(0);
    } finally {
      release.resolve();
      await first;
    }
    expect(square.keys).toHaveLength(2);
    expect(square.refunds).toHaveLength(0);
    expect((await orders())[0]).toMatchObject({ paid: true, status: "open" });
    expect(await sql`select 1 from emails`).toHaveLength(1);
  });

  it("answers a repeat with the same order and the same link", async () => {
    const input = online();
    const first = await placeOnlineOrder(sql, input);
    const second = await placeOnlineOrder(sql, input);
    expect(second).toMatchObject({ code: first.code, token: first.token, time: first.time });
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(1);
    const emails = await sql`select 1 from emails`;
    expect(emails).toHaveLength(1);
  });

  it("makes one order and one charge when both arrive at the same moment", async () => {
    const square = pretendSquare();
    const input = online({ sourceId: "cnon:card-ok" });
    const results = await Promise.allSettled([placeOnlineOrder(sql, input), placeOnlineOrder(sql, input), placeOnlineOrder(sql, input)]);
    const placed = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    expect(placed.length).toBeGreaterThanOrEqual(1);
    expect(new Set(placed.map((order) => order.code)).size).toBe(1);
    // Anyone turned away was told to wait, never that the payment failed.
    for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ status: 409 });
    expect(square.payments).toHaveLength(1);
    expect(await orders()).toEqual([expect.objectContaining({ status: "open", paid: true })]);
  });

  it("does the same for an order paid on the phone at a table", async () => {
    await openAt(sql, at(17, 0), { dineInPhoneOrdering: true, dineInPayment: "phone" });
    const square = pretendSquare();
    square.loseAnswers = 1;
    const table = {
      mode: "dineIn" as const,
      table: "b2",
      tableKey: testTableKey("b2"),
      items: [newPie("myPie")],
      name: "Sam",
      pay: "card",
      sourceId: "cnon:card-ok",
      idempotencyKey: "table-safety-checkout-key-01",
      origin: "https://example.test",
    };
    await expect(placeInPersonOrder(sql, table)).rejects.toMatchObject({ status: 502 });
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(0);
    const placed = await placeInPersonOrder(sql, table);
    expect(square.payments).toHaveLength(1);
    expect((await loadDay(sql, FRIDAY)).orders).toEqual([expect.objectContaining({ code: placed.code, paid: true, table: "b2" })]);
  });
});

describe("refunds that fail", () => {
  it("reserves the original pickup until a cancellation is paid back and blocks a concurrent partial refund", async () => {
    const square = pretendSquare();
    await openAt(sql, at(17, 0), { piesPerBlock: Array(7).fill({ max: 1, min: 1 }) });
    const placed = await placeOnlineOrder(sql, online());
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    const refunding = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    square.beforeRefund = async () => {
      square.beforeRefund = undefined;
      refunding.resolve();
      await release.promise;
    };
    const cancel = cancelByCustomer(sql, placed.code, { token: placed.token });
    await refunding.promise;
    try {
      await expect(refundOrder(sql, order.id, 500, admin, 0)).rejects.toMatchObject({ status: 409 });
      await expect(cancelByStaff(sql, order.id, admin)).rejects.toMatchObject({ status: 409 });
      await expect(setItemStage(sql, order.items[0].id, "in", employee)).rejects.toMatchObject({ status: 409 });
      await expect(placeOnlineOrder(sql, online())).rejects.toMatchObject({ status: 409, extra: { refreshTimes: true } });
      expect((await orders())[0]).toMatchObject({ status: "open", refunded_cents: 0 });
    } finally {
      square.refundsDown = true;
      release.resolve();
      await expect(cancel).rejects.toMatchObject({ status: 502 });
    }
    expect(square.refunds).toHaveLength(0);
    expect((await orders())[0]).toMatchObject({ status: "open", refunded_cents: 0 });
    square.refundsDown = false;
    await cancelByStaff(sql, order.id, admin);
    expect(square.refunds).toEqual([expect.objectContaining({ amount: 2800 })]);
    expect((await placeOnlineOrder(sql, online())).time).toBe(at(19, 30));
    expect(await sql`select 1 from emails where subject like '%canceled%'`).toHaveLength(1);
  });

  it("rechecks cancellation after a cook starts the order and rejects the old staff screen too", async () => {
    const square = pretendSquare();
    const placed = await placeOnlineOrder(sql, online());
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    const { revision } = await getStaffOrder(sql, order.id);
    await setItemStage(sql, order.items[0].id, "in", employee);
    await expect(cancelByCustomer(sql, placed.code, { token: placed.token })).rejects.toMatchObject({ status: 409 });
    await expect(cancelByStaff(sql, order.id, admin, revision)).rejects.toMatchObject({ status: 409 });
    expect(square.refunds).toHaveLength(0);
    expect((await orders())[0].status).toBe("open");
  });

  it("resumes the same partial refund after a lost answer before allowing another amount or cancellation", async () => {
    const square = pretendSquare();
    const placed = await placeOnlineOrder(sql, online());
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    square.loseRefundAnswer = true;
    await expect(refundOrder(sql, order.id, 500, admin, 0)).rejects.toMatchObject({ status: 502 });
    square.loseRefundAnswer = false;
    await expect(refundOrder(sql, order.id, 800, admin, 0)).rejects.toMatchObject({ status: 502 });
    await expect(cancelByCustomer(sql, placed.code, { token: placed.token })).rejects.toMatchObject({ status: 502 });
    expect(square.keys).toHaveLength(3);
    await refundOrder(sql, order.id, 500, admin, 0);
    expect((await orders())[0]).toMatchObject({ status: "open", refunded_cents: 500 });
    await cancelByStaff(sql, order.id, admin);
    expect(square.refunds.map((refund) => refund.amount)).toEqual([500, 2300]);
    expect((await orders())[0]).toMatchObject({ status: "cancelled", refunded_cents: 2800 });
  });

  it("does not count a failed refund as money returned even if the response has a successful HTTP status", async () => {
    const square = pretendSquare();
    await placeOnlineOrder(sql, online({ sourceId: "cnon:card-ok" }));
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    square.refundStatus = "FAILED";
    await expect(refundOrder(sql, order.id, 1000, admin, 0)).rejects.toMatchObject({ status: 502 });
    expect((await orders())[0].refunded_cents).toBe(0);
  });

  it("does not cancel a customer's order when the refund cannot be made, and says so", async () => {
    const square = pretendSquare();
    const placed = await placeOnlineOrder(sql, online({ sourceId: "cnon:card-ok" }));
    square.refundsDown = true;
    await expect(cancelByCustomer(sql, placed.code, { token: placed.token })).rejects.toMatchObject({ status: 502, message: expect.stringContaining("has not been canceled") });
    expect((await orders())[0]).toMatchObject({ status: "open", refunded_cents: 0 });
    expect(await sql`select 1 from emails where subject like '%canceled%'`).toHaveLength(0);

    square.refundsDown = false;
    const after = await cancelByCustomer(sql, placed.code, { token: placed.token });
    expect(after).toMatchObject({ status: "cancelled", refunded: 2800 });
    expect(square.refunds).toHaveLength(1);
  });

  it("does the same for staff, and trying again works", async () => {
    const square = pretendSquare();
    await placeOnlineOrder(sql, online({ sourceId: "cnon:card-ok" }));
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    square.refundsDown = true;
    await expect(cancelByStaff(sql, order.id, admin)).rejects.toMatchObject({ status: 502, message: expect.stringContaining("refund did not go through") });
    expect((await orders())[0]).toMatchObject({ status: "open", refunded_cents: 0 });
    await expect(refundOrder(sql, order.id, 500, admin, 0)).rejects.toMatchObject({ status: 502 });

    square.refundsDown = false;
    await cancelByStaff(sql, order.id, admin);
    expect((await orders())[0]).toMatchObject({ status: "cancelled", refunded_cents: 2800 });
  });

  it("records a refund once when the button is pressed twice at once", async () => {
    const square = pretendSquare();
    await placeOnlineOrder(sql, online({ sourceId: "cnon:card-ok" }));
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    await Promise.allSettled([refundOrder(sql, order.id, 1000, admin, 0), refundOrder(sql, order.id, 1000, admin, 0)]);
    expect(square.refunds).toHaveLength(1);
    expect((await orders())[0].refunded_cents).toBe(1000);
  });

  it("refuses a second press that arrives after the first refund has finished", async () => {
    const square = pretendSquare();
    await placeOnlineOrder(sql, online({ sourceId: "cnon:card-ok" }));
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    await refundOrder(sql, order.id, 1000, admin, 0);
    await expect(refundOrder(sql, order.id, 1000, admin, 0)).rejects.toMatchObject({ status: 409 });
    expect(square.refunds).toHaveLength(1);
    expect((await orders())[0].refunded_cents).toBe(1000);
    // Having looked again, the admin can refund more.
    await refundOrder(sql, order.id, 500, admin, 1000);
    expect((await orders())[0].refunded_cents).toBe(1500);
  });
});

describe("other fixes", () => {
  it("counts the cancel cut-off across midnight", async () => {
    await openAt(sql, at(22, 0), { cancelCutoffMinutes: 24 * 60 });
    const placed = await placeOnlineOrder(sql, online({ date: SATURDAY, block: at(12, 0) }));
    // Pickup is 14 hours away and the cut-off is a whole day.
    expect((await getCustomerOrder(sql, placed.code, { token: placed.token })).canCancel).toBe(false);
  });

  it("updates what a table owes when staff change an order that is not paid yet", async () => {
    await openAt(sql, at(17, 0), { dineInPhoneOrdering: true, dineInPayment: "reader" });
    await placeInPersonOrder(sql, {
      mode: "dineIn",
      table: "b2",
      tableKey: testTableKey("b2"),
      items: [newPie("large")],
      name: "Sam",
      pay: "later",
      idempotencyKey: "table-safety-checkout-key-02",
      origin: "https://example.test",
    });
    const [before] = (await loadDay(sql, FRIDAY)).orders;
    expect(before.total).toBe(2800);
    await editStaffOrder(sql, before.id, { text: "B2 3 P", actor: employee });
    const [after] = (await loadDay(sql, FRIDAY)).orders;
    expect(after.total).toBe(3 * 2800);
  });

  it("refuses a huge order sent from a phone in the restaurant", async () => {
    await openAt(sql, at(17, 0), { dineInPhoneOrdering: true, dineInPayment: "reader" });
    const big = {
      mode: "dineIn" as const,
      table: "b2",
      tableKey: testTableKey("b2"),
      items: [{ ...newPie("large"), quantity: 13 }],
      name: "Sam",
      pay: "later",
      idempotencyKey: "table-safety-checkout-key-03",
      origin: "https://example.test",
    };
    await expect(placeInPersonOrder(sql, big)).rejects.toThrow(/order with our staff/);
  });

  it("does not hand a guest's orders to whoever signs up with their email", async () => {
    const placed = await placeOnlineOrder(sql, online({ email: "victim@example.com" }));
    const stranger = await registerCustomer(sql, { email: "victim@example.com", name: "Not Pat", password: "pizza-night-1" });
    expect(await listCustomerOrders(sql, stranger.customerId)).toHaveLength(0);
    await expect(getCustomerOrder(sql, placed.code, { customerId: stranger.customerId })).rejects.toMatchObject({ status: 404 });

    // Opening the order's own link while signed in is what adds it to an account.
    await claimOrder(sql, placed.code, "not-the-key", stranger.customerId);
    expect(await listCustomerOrders(sql, stranger.customerId)).toHaveLength(0);
    await claimOrder(sql, placed.code, placed.token, stranger.customerId);
    expect(await listCustomerOrders(sql, stranger.customerId)).toHaveLength(1);
  });
});

describe("a refused card and Square's records", () => {
  it("closes the order it made in Square, and a good card then gets an order of its own", async () => {
    const square = pretendSquare();
    square.declined = true;
    await expect(placeOnlineOrder(sql, online({ sourceId: "cnon:card-declined" }))).rejects.toMatchObject({ status: 402, extra: { squareOrderCancelled: true } });
    expect(square.orders).toHaveLength(1);
    expect(square.cancelledOrders).toEqual(square.orders);
    expect(await orders()).toHaveLength(0);

    square.declined = false;
    await placeOnlineOrder(sql, online({ sourceId: "cnon:card-ok" }));
    expect(square.orders).toHaveLength(2);
    expect(square.cancelledOrders).toHaveLength(1);
    expect(square.payments).toHaveLength(1);
    expect(square.payments[0].order_id).toBe(square.orders[1]);
    expect((await orders())[0]).toMatchObject({ status: "open", paid: true });
  });

  it("leaves the order alone when there was no answer, because the card may have been charged", async () => {
    const square = pretendSquare();
    square.down = true;
    await expect(placeOnlineOrder(sql, online({ sourceId: "cnon:card-ok" }))).rejects.toMatchObject({ extra: { retry: true } });
    expect(square.cancelledOrders).toHaveLength(0);
  });
});

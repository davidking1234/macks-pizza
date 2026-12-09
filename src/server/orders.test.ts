import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { boardBlocks } from "@/lib/board";
import { newPie } from "@/lib/order";
import type { Sql } from "./db";
import {
  cancelByCustomer,
  cancelByStaff,
  createStaffOrder,
  editStaffOrder,
  getCustomerOrder,
  loadDay,
  pickupDays,
  placeInPersonOrder,
  placeOnlineOrder,
  refundOrder,
  searchOrders,
  setBlockClosed,
  setItemStage,
  setOrderDone,
  type Actor,
  type OnlineOrderInput,
} from "./orders";
import { PRACTICE_CARD_DECLINED, PRACTICE_CARD_OK } from "./payments";
import { renewTableKeys, tableKeys } from "./table-keys";
import { at, closeTestDb, FRIDAY, openAt, SATURDAY, testDb, testTableKey } from "./testing";

let sql: Sql;
let counter = 0;
const employee: Actor = { name: "Kitchen", role: "employee" };
const admin: Actor = { name: "Bob", role: "admin" };

function online(changes: Partial<OnlineOrderInput> = {}): OnlineOrderInput {
  counter += 1;
  return {
    items: [newPie("large")],
    date: FRIDAY,
    block: at(18, 30),
    name: "Pat Jones",
    phone: "609-555-0100",
    email: "pat@example.com",
    tipCents: 0,
    sourceId: `practice:${PRACTICE_CARD_OK}`,
    idempotencyKey: `test-checkout-key-${String(counter).padStart(8, "0")}`,
    origin: "https://example.test",
    ...changes,
  };
}

beforeEach(async () => {
  sql = await testDb();
  await openAt(sql, at(17, 0));
});
afterAll(closeTestDb);

describe("online pickup orders", () => {
  it("gives the first free minute in the chosen block and puts the order on the board", async () => {
    const first = await placeOnlineOrder(sql, online());
    const second = await placeOnlineOrder(sql, online());
    expect(first.time).toBe(at(18, 30));
    expect(second.time).toBe(at(18, 31));
    expect(first.movedToLaterBlock).toBe(false);

    const day = await loadDay(sql, FRIDAY);
    expect(day.orders).toHaveLength(2);
    expect(day.orders[0]).toMatchObject({ kind: "pickup", source: "online", paid: true, total: 2800, name: "Pat Jones" });
    expect(day.orders[0].items[0].text).toBe("P");
  });

  it("prices on the server, adds the tip and saves a confirmation email", async () => {
    const pie = { ...newPie("large"), left: { specialty: "boardwalk" }, toppings: [{ name: "Pepperoni", portion: "right" }] };
    const placed = await placeOnlineOrder(sql, online({ items: [pie, { type: "simple", itemId: "caesar", quantity: 2 }], tipCents: 500 }));
    const order = await getCustomerOrder(sql, placed.code, { token: placed.token });
    // Half Boardwalk on a plain pie is $34, plus half pepperoni $3, plus two salads $20.
    expect(order.subtotal).toBe(3400 + 300 + 2000);
    expect(order.total).toBe(order.subtotal + 500);
    const [email] = await sql`select to_email, subject, body_text from emails`;
    expect(email.to_email).toBe("pat@example.com");
    expect(email.subject).toContain("6:30");
    expect(email.body_text).toContain(`/order/${placed.code}?k=${placed.token}`);
  });

  it("moves to the next block when the chosen one is full", async () => {
    await openAt(sql, at(17, 0), { piesPerBlock: Array(7).fill({ max: 4, min: 3 }) });
    const big = { ...newPie("large"), quantity: 4 };
    await placeOnlineOrder(sql, online({ items: [big] }));
    const next = await placeOnlineOrder(sql, online());
    expect(next.time).toBe(at(18, 35));
    expect(next.movedToLaterBlock).toBe(true);
  });

  it("never gives two orders arriving together the same minute", async () => {
    const placed = await Promise.all(Array.from({ length: 5 }, () => placeOnlineOrder(sql, online())));
    expect(new Set(placed.map((order) => order.time)).size).toBe(5);
  });

  it("keeps nothing when the card is declined", async () => {
    await expect(placeOnlineOrder(sql, online({ sourceId: `practice:${PRACTICE_CARD_DECLINED}` }))).rejects.toMatchObject({ status: 402 });
    const [count] = await sql`select count(*)::int as n from orders`;
    expect(count.n).toBe(0);
    // The time it held is free again.
    expect((await placeOnlineOrder(sql, online())).time).toBe(at(18, 30));
  });

  it("does not order twice when the button is tapped twice", async () => {
    const input = online();
    const first = await placeOnlineOrder(sql, input);
    // The second tap gets the same order back, not a second one.
    expect((await placeOnlineOrder(sql, input)).code).toBe(first.code);
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(1);
  });

  it("refuses what the menu does not allow online", async () => {
    await expect(placeOnlineOrder(sql, online({ items: [{ ...newPie("large"), quantity: 11 }] }))).rejects.toThrow(/up to 10 pies/);
    await expect(placeOnlineOrder(sql, online({ items: [{ type: "slice", quantity: 1, toppings: [] }] }))).rejects.toThrow(/restaurant only/);
    await expect(placeOnlineOrder(sql, online({ items: [{ type: "simple", itemId: "fountain", quantity: 1 }] }))).rejects.toThrow(/restaurant only/);
    await expect(placeOnlineOrder(sql, online({ items: [{ ...newPie("large"), toppings: [{ name: "Pineapple", portion: "whole" }] }] }))).rejects.toThrow(/not on the menu/);
    await expect(placeOnlineOrder(sql, online({ date: "2027-07-20" }))).rejects.toThrow(/7 days ahead/);
  });

  it("offers times from ten minutes out, up to seven days ahead, and skips closed blocks", async () => {
    await setBlockClosed(sql, FRIDAY, at(17, 15), true, employee);
    const { open, days } = await pickupDays(sql, 1);
    expect(open).toBe(true);
    expect(days).toHaveLength(8);
    expect(days[0].blocks[0]).toBe(at(17, 10));
    expect(days[0].blocks).not.toContain(at(17, 15));
    expect(days[0].blocks.at(-1)).toBe(at(20, 55));
    expect(days[1].date).toBe(SATURDAY);
    expect(days[1].blocks[0]).toBe(at(11, 35));
  });

  it("uses the next time when the chosen one has just passed", async () => {
    const placed = await placeOnlineOrder(sql, online({ block: at(17, 5) }));
    expect(placed).toMatchObject({ time: at(17, 10), movedToLaterBlock: true });
  });

  it("can be ordered for a later day", async () => {
    const placed = await placeOnlineOrder(sql, online({ date: SATURDAY, block: at(12, 0) }));
    expect(placed.time).toBe(at(12, 0));
    expect((await loadDay(sql, SATURDAY)).orders).toHaveLength(1);
  });

  it("is closed when online ordering is switched off or the season is over", async () => {
    await openAt(sql, at(17, 0), { onlineOrdering: false });
    await expect(placeOnlineOrder(sql, online())).rejects.toMatchObject({ status: 409 });
    await openAt(sql, at(17, 0), { season: { closed: true, banner: "Closed", headline: "", note: "" } });
    expect((await pickupDays(sql, 1)).open).toBe(false);
  });
});

describe("cancelling", () => {
  it("lets a customer cancel with a refund until two hours before", async () => {
    const placed = await placeOnlineOrder(sql, online({ block: at(19, 30), tipCents: 200 }));
    const before = await getCustomerOrder(sql, placed.code, { token: placed.token });
    expect(before.canCancel).toBe(true);
    const after = await cancelByCustomer(sql, placed.code, { token: placed.token });
    expect(after.status).toBe("cancelled");
    expect(after.refunded).toBe(3000);
    expect((await loadDay(sql, FRIDAY)).orders[0].status).toBe("cancelled");
    const emails = await sql`select subject from emails order by created_at`;
    expect(emails.at(-1)?.subject).toContain("cancelled");
  });

  it("refuses a late cancel and a wrong link", async () => {
    const placed = await placeOnlineOrder(sql, online({ block: at(18, 30) }));
    expect((await getCustomerOrder(sql, placed.code, { token: placed.token })).canCancel).toBe(false);
    await expect(cancelByCustomer(sql, placed.code, { token: placed.token })).rejects.toMatchObject({ status: 409 });
    await expect(getCustomerOrder(sql, placed.code, { token: "wrong" })).rejects.toMatchObject({ status: 404 });
  });

  it("needs an admin to cancel an order paid by card", async () => {
    await placeOnlineOrder(sql, online());
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    await expect(cancelByStaff(sql, order.id, employee)).rejects.toMatchObject({ status: 403 });
    await cancelByStaff(sql, order.id, admin);
    const [after] = (await loadDay(sql, FRIDAY)).orders;
    expect(after).toMatchObject({ status: "cancelled", refunded: 2800 });
  });

  it("lets an admin refund part of an order", async () => {
    await placeOnlineOrder(sql, online());
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    await refundOrder(sql, order.id, 800, admin, 0);
    await expect(refundOrder(sql, order.id, 2500, admin, 800)).rejects.toThrow(/more than is left/);
    expect((await loadDay(sql, FRIDAY)).orders[0].refunded).toBe(800);
  });
});

describe("orders typed by staff", () => {
  it("reads shorthand into a pickup order at the typed time", async () => {
    const order = await createStaffOrder(sql, { text: "P 1/2 pep / Mp ga 645 Kelly", actor: employee });
    expect(order).toMatchObject({ kind: "pickup", source: "staff", time: at(18, 45), name: "Kelly", paid: false });
    expect(order.items.map((item) => item.text)).toEqual(["P ½ pep", "Mp ga"]);
    // Half pepperoni on a large is $31; a My Pie Glenwood Avenue is $24.
    expect(order.total).toBe(3100 + 2400);
  });

  it("slots a table order ten minutes from now and a bare order as a walk-in", async () => {
    const table = await createStaffOrder(sql, { text: "P bw b2", actor: employee });
    expect(table).toMatchObject({ kind: "dineIn", table: "b2", time: at(17, 10) });
    const walkIn = await createStaffOrder(sql, { text: "2 p", actor: employee });
    expect(walkIn).toMatchObject({ kind: "walkIn", table: "counter", time: at(17, 10) });
    // Two pies are two lines, so each can be stamped.
    expect(walkIn.items).toHaveLength(2);
  });

  it("may use a time that is full, and a typed amount overrides ours", async () => {
    await openAt(sql, at(17, 0), { piesPerBlock: Array(7).fill({ max: 1, min: 1 }) });
    await placeOnlineOrder(sql, online());
    const order = await createStaffOrder(sql, { text: "P pep 630 Smith $30 pd", actor: employee });
    expect(order).toMatchObject({ time: at(18, 30), total: 3000, paid: true, paymentMethod: "register" });
  });

  it("stamps pies in and out, marks orders done, and counts pies per block", async () => {
    const order = await createStaffOrder(sql, { text: "P / P pep 630 Smith", actor: employee });
    await setItemStage(sql, order.items[0].id, "in", employee);
    await setItemStage(sql, order.items[1].id, "out", employee);
    let day = await loadDay(sql, FRIDAY);
    expect(day.orders[0].items.map((item) => item.stage)).toEqual(["in", "out"]);
    expect(day.orders[0].items[0].inAt).toBe(at(17, 0));
    const block = boardBlocks(day).find((entry) => entry.start === at(18, 30));
    expect(block?.pies).toBe(2);

    await setOrderDone(sql, order.id, true, employee);
    await setItemStage(sql, order.items[1].id, "in", employee);
    day = await loadDay(sql, FRIDAY);
    expect(day.orders[0].status).toBe("open");
    expect(day.orders[0].items[1].outAt).toBeUndefined();
  });

  it("keeps stamps on lines that did not change when an order is edited", async () => {
    const order = await createStaffOrder(sql, { text: "P / P pep 630 Smith", actor: employee });
    await setItemStage(sql, order.items[1].id, "in", employee);
    const edited = await editStaffOrder(sql, order.id, { text: "P mush / P pep 640 Smith", actor: employee });
    expect(edited.time).toBe(at(18, 40));
    expect(edited.items.map((item) => [item.text, item.stage])).toEqual([
      ["P mush", "waiting"],
      ["P pep", "in"],
    ]);
  });

  it("raises the day's version on every change", async () => {
    const before = (await loadDay(sql, FRIDAY)).version;
    const order = await createStaffOrder(sql, { text: "P 630 Smith", actor: employee });
    const afterAdd = (await loadDay(sql, FRIDAY)).version;
    await setItemStage(sql, order.items[0].id, "in", employee);
    const afterStamp = (await loadDay(sql, FRIDAY)).version;
    expect(afterAdd).toBeGreaterThan(before);
    expect(afterStamp).toBeGreaterThan(afterAdd);
  });
});

describe("order history", () => {
  it("lists a whole day however busy it was, and searches by name across days", async () => {
    for (let index = 0; index < 205; index += 1) {
      await createStaffOrder(sql, { text: `P 6${String(index % 60).padStart(2, "0")} Guest${index}`, date: FRIDAY, actor: employee });
    }
    await createStaffOrder(sql, { text: "P 615 Kowalski", date: FRIDAY, actor: employee });
    await createStaffOrder(sql, { text: "P 630 Kowalski", date: SATURDAY, actor: employee });
    expect(await searchOrders(sql, { date: FRIDAY })).toHaveLength(206);
    const found = await searchOrders(sql, { text: "kowal" });
    expect(found.map((order) => order.date).sort()).toEqual([FRIDAY, SATURDAY]);
    expect(await searchOrders(sql, { text: "guest" })).toHaveLength(200);
  });
});

describe("ordering from a phone in the restaurant", () => {
  const table = (changes = {}) => ({
    mode: "dineIn" as const,
    table: "b2",
    tableKey: testTableKey("b2"),
    items: [newPie("myPie"), { type: "slice", quantity: 2, toppings: ["Pepperoni"] }, { type: "simple", itemId: "fountain", quantity: 1 }],
    name: "Sam",
    pay: "later",
    idempotencyKey: `table-checkout-key-${String(++counter).padStart(8, "0")}`,
    origin: "https://example.test",
    ...changes,
  });

  it("is off until an admin switches it on", async () => {
    await expect(placeInPersonOrder(sql, table())).rejects.toMatchObject({ status: 409 });
  });

  it("takes a table order to pay at the reader, slices included", async () => {
    await openAt(sql, at(17, 0), { dineInPhoneOrdering: true, dineInPayment: "reader" });
    const placed = await placeInPersonOrder(sql, table());
    expect(placed.time).toBe(at(17, 10));
    const [order] = (await loadDay(sql, FRIDAY)).orders;
    expect(order).toMatchObject({ kind: "dineIn", table: "b2", paid: false, total: 1500 + 1200 + 300 });
  });

  it("only takes an order that carries the key from that table's printed code", async () => {
    await openAt(sql, at(17, 0), { dineInPhoneOrdering: true, walkInPhoneOrdering: true, dineInPayment: "reader" });
    await expect(placeInPersonOrder(sql, table({ tableKey: undefined }))).rejects.toMatchObject({ status: 403 });
    // Another table's key does not work here, and nor does the counter's.
    await expect(placeInPersonOrder(sql, table({ tableKey: testTableKey("b3") }))).rejects.toMatchObject({ status: 403 });
    await expect(placeInPersonOrder(sql, table({ tableKey: testTableKey("counter") }))).rejects.toMatchObject({ status: 403 });
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(0);

    // Making new codes stops every old one working.
    const keys = await tableKeys(sql);
    expect(keys.b2).toBe(testTableKey("b2"));
    expect(Object.keys(keys)).toHaveLength(17);
    const fresh = await renewTableKeys(sql);
    expect(fresh.b2).not.toBe(keys.b2);
    await expect(placeInPersonOrder(sql, table())).rejects.toThrow(/out of date/);
    await placeInPersonOrder(sql, table({ tableKey: fresh.b2 }));
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(1);
  });

  it("takes payment on the phone when that is switched on, and always for walk-ins", async () => {
    await openAt(sql, at(17, 0), { dineInPhoneOrdering: true, walkInPhoneOrdering: true, dineInPayment: "phone" });
    await expect(placeInPersonOrder(sql, table())).rejects.toThrow(/refresh/);
    await placeInPersonOrder(sql, table({ pay: "card", sourceId: `practice:${PRACTICE_CARD_OK}`, tipCents: 300 }));
    await placeInPersonOrder(sql, table({ mode: "walkIn", table: undefined, tableKey: testTableKey("counter"), pay: "card", sourceId: `practice:${PRACTICE_CARD_OK}` }));
    const orders = (await loadDay(sql, FRIDAY)).orders;
    expect(orders.map((order) => [order.kind, order.paid, order.table])).toEqual([
      ["dineIn", true, "b2"],
      ["walkIn", true, "counter"],
    ]);
  });
});

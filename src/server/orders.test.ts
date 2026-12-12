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
  getStaffOrder,
  moveOrder,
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
import { advancePretendTime } from "./clock";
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
    expect(email.body_text).toContain(`/order/${placed.code}#k=${placed.token}`);
  });

  it("requires a new price review before placing or charging a stale browser quote", async () => {
    const input = online({ tipCents: 300, expectedTotalCents: 2800 });
    await expect(placeOnlineOrder(sql, input)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/price changed/) });
    expect(await sql`select id from orders`).toHaveLength(0);
    await placeOnlineOrder(sql, { ...input, expectedTotalCents: 3100 });
    expect((await loadDay(sql, FRIDAY)).orders[0]).toMatchObject({ total: 3100, paid: true });
  });

  it("requires a new choice before payment when the chosen block is full", async () => {
    await openAt(sql, at(17, 0), { piesPerBlock: Array(7).fill({ max: 4, min: 3 }) });
    const big = { ...newPie("large"), quantity: 4 };
    await placeOnlineOrder(sql, online({ items: [big] }));
    await expect(placeOnlineOrder(sql, online())).rejects.toMatchObject({ status: 409, extra: { refreshTimes: true } });
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(1);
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

  it("requires confirmation again when the chosen window has passed", async () => {
    await expect(placeOnlineOrder(sql, online({ block: at(17, 5) }))).rejects.toMatchObject({ status: 409 });
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(0);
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
    expect(emails.at(-1)?.subject).toContain("canceled");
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
    await expect(createStaffOrder(sql, { text: "P pep 630 Smith $30 pd", actor: employee })).rejects.toMatchObject({ extra: { override: true } });
    const order = await createStaffOrder(sql, { text: "P pep 630 Smith $30 pd", override: true, actor: employee });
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
    expect(edited.changedAfterStart).toBe(true);
    await setOrderDone(sql, order.id, true, employee);
    await expect(editStaffOrder(sql, order.id, { text: "P 640 Smith", actor: employee })).rejects.toThrow(/Bring this order back/);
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
    // This fixture exercises history pagination, not scheduling 205 calls.
    await sql`insert into orders (service_date, code, name, kind, source, time_min, subtotal_cents, total_cents)
      select ${FRIDAY}, 'code' || n, 'Guest' || n, 'pickup', 'staff', 1080 + n % 60, 2800, 2800 from generate_series(1,205) n`;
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

  it("checks a table’s price before sending the order to the kitchen", async () => {
    await openAt(sql, at(17, 0), { dineInPhoneOrdering: true, dineInPayment: "reader" });
    await expect(placeInPersonOrder(sql, table({ expectedTotalCents: 3100 }))).rejects.toThrow(/price changed/);
    expect(await sql`select id from orders`).toHaveLength(0);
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

describe("Friday call desk and shared kitchen capacity", () => {
  const staff = (text: string, options = {}) => createStaffOrder(sql, { text, actor: employee, ...options });
  beforeEach(async () => { await openAt(sql, at(18, 30)); });

  it("refuses the 5:35 screenshot and retains the caller's $31 order at 6:40 instead", async () => {
    await expect(staff("P 1/2 pep 535 DUMMY ORDER", { override: true })).rejects.toMatchObject({
      status: 409, extra: { alternative: at(18, 40) },
    });
    await expect(staff("P 635 Smith")).rejects.toThrow(/10 minutes/);
    await expect(staff("P Jones", { date: "2027-07-08" })).rejects.toThrow(/passed/);
    expect((await loadDay(sql, FRIDAY)).orders).toHaveLength(0);
    expect(await staff("P 1/2 pep Jones 609-555-0100")).toMatchObject({ kind: "pickup", name: "Jones", phone: "6095550100", time: at(18, 40), total: 3100 });
    expect(await staff("P 535 Jones", { date: SATURDAY })).toMatchObject({ time: at(17, 35) });
  });

  it("places a whole three-pie order after 19, distinguishes sides and counts in-person exceptions", async () => {
    await staff("19 P 640 Smith");
    expect((await staff("3 P Jones")).time).toBe(at(18, 45));
    expect((await staff("P / 2 Salads Whitehead")).time).toBe(at(18, 41));
    expect((await pickupDays(sql, 0)).days[0].firstMinute).toBe(at(18, 42));
    expect(await staff("P 1/2 pep b1")).toMatchObject({ time: at(18, 40), kind: "dineIn" });
    expect(await staff("P Taylor", { mode: "walkIn" })).toMatchObject({ time: at(18, 40), kind: "walkIn" });
    expect(boardBlocks(await loadDay(sql, FRIDAY)).find(b => b.start === at(18, 40))?.pies).toBe(22);
    expect((await pickupDays(sql, 1)).days[0].firstMinute).toBe(at(18, 46));
    await expect(staff("21 P Jones")).rejects.toThrow(/Too many pies/);
  });

  it("shares the same clock, respects changed lead times and keeps holds off a paused online block", async () => {
    await openAt(sql, at(18, 30), { pickupLeadMinutes: 13, inPersonLeadMinutes: 7 });
    expect((await pickupDays(sql, 1)).days[0].firstMinute).toBe(at(18, 43));
    await advancePretendTime(sql, 2);
    await expect(staff("P Jones", { expectedTime: at(18, 43) })).rejects.toMatchObject({ status: 409 });
    await setBlockClosed(sql, FRIDAY, at(18, 45), true, employee);
    expect((await pickupDays(sql, 1)).days[0].firstMinute).toBe(at(18, 50));
    expect((await staff("P Jones")).time).toBe(at(18, 45));
    expect((await staff("P b1")).time).toBe(at(18, 39));
  });

  it("allows one of two checkouts for the last pie and charges only the winner", async () => {
    await staff("19 P 640 Smith");
    const results = await Promise.allSettled([1, 2].map(() => placeOnlineOrder(sql, online({ block: at(18, 40) }))));
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const day = await loadDay(sql, FRIDAY);
    expect(day.orders.filter(o => o.paid)).toHaveLength(1);
    expect(day.held).toHaveLength(0);
    expect(day.orders.flatMap(o => o.items)).toHaveLength(20);
  });

  it("serializes mixed phone and online arrivals and replays a lost staff response only once", async () => {
    await staff("18 P 640 Oakes");
    const key = { requestId: "staff-retry-key-2027-0001" };
    await Promise.allSettled([staff("P Jones", key), staff("P Jones", key), staff("P Smith"),
      ...[1, 2, 3].map(() => placeOnlineOrder(sql, online({ block: at(18, 40) })))]);
    const day = await loadDay(sql, FRIDAY);
    expect(day.orders.filter(o => o.name === "Jones")).toHaveLength(1);
    expect(day.orders.filter(o => o.name === "Smith")).toHaveLength(1);
    expect(boardBlocks(day).find(b => b.start === at(18, 40))?.pies).toBe(20);
    await expect(staff("P Changed", key)).rejects.toMatchObject({ status: 409 });
  });

  it("does not lose a new stamp, overwrite an edit, or silently overfill on move", async () => {
    const order = await staff("P Jones");
    const old = await getStaffOrder(sql, order.id);
    const line = order.items[0].id;
    await setItemStage(sql, line, "in", employee, "waiting");
    await expect(setItemStage(sql, line, "out", employee, "waiting")).rejects.toMatchObject({ status: 409 });
    await expect(editStaffOrder(sql, order.id, { actor: employee, text: "P Smith", revision: old.revision })).rejects.toMatchObject({ status: 409 });
    const second = await staff("20 P 700 Oakes");
    await expect(moveOrder(sql, order.id, at(19), employee)).rejects.toMatchObject({ extra: { override: true } });
    await expect(moveOrder(sql, order.id, at(17), employee, true)).rejects.toThrow(/passed/);
    await cancelByStaff(sql, second.id, employee);
    await moveOrder(sql, order.id, at(19), employee);
    expect((await getStaffOrder(sql, order.id)).items[0].stage).toBe("in");
  });

  it("never reads a customer's note or name as toppings, time or another pizza", async () => {
    const notes = ["ring bell on arrival / ready by 6"];
    await placeOnlineOrder(sql, online({ name: "Tom White", items: [{ ...newPie("large"), notes }], block: at(19) }));
    const ticket = (await loadDay(sql, FRIDAY)).orders[0];
    const detail = await getStaffOrder(sql, ticket.id);
    const edit = await editStaffOrder(sql, ticket.id, { text: detail.shorthand.replace("7:00", "7:15"), actor: employee });
    expect(edit).toMatchObject({ time: at(19, 15), name: "Tom White", total: 2800 });
    expect(edit.items).toHaveLength(1);
    expect(edit.items[0].item).toMatchObject({ toppings: [], notes });
  });
});

it("requires renewed approval if another caller books before shortened hours are saved", async () => {
  const { updateSettingsAs, getSettings } = await import("./settings");
  const close = { specialDays: [{ date: FRIDAY, hours: null }] };
  const save = (reviewed?: string) => updateSettingsAs(sql, "admin", "Bob", close, reviewed);
  await placeOnlineOrder(sql, online());
  const first = await save().catch(error => error);
  expect(first).toMatchObject({ status: 409, extra: { review: expect.any(String) } });
  expect((await getSettings(sql)).specialDays).toHaveLength(0);
  await createStaffOrder(sql, { actor: employee, text: "P 705 Jones" });
  const second = await save(first.extra.review).catch(error => error);
  expect(second).toMatchObject({ status: 409, message: expect.stringMatching(/^2 orders/) });
  await save(second.extra.review);
  const day = await loadDay(sql, FRIDAY);
  expect(day.window).toBeNull();
  expect(day.orders).toHaveLength(2);
  expect(day.orders.some(order => order.paid && order.status === "open")).toBe(true);
});

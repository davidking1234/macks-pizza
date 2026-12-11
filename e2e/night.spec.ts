import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { at, call, DECLINED_CARD, FRIDAY, orderBody, plainPie, refused, signIn, staff, startNight, type Placed } from "./helpers";

/**
 * One practice Friday from open to close: customers order and pay online,
 * the kitchen works the board, orders are changed, cancelled and refunded,
 * and the sales report adds up at the end.
 *
 * The customer's side goes through the same web addresses the ordering
 * pages use; the kitchen's side is done on the real board in a browser.
 */

interface CustomerOrder {
  status: string;
  time: number;
  total: number;
  subtotal: number;
  tip: number;
  refunded: number;
  paid: boolean;
  canCancel: boolean;
  progress: { pies: number; inOven: number; out: number };
}

interface Board {
  orders: { id: string; name?: string; status: string; paid: boolean; total: number; items: { id: string; stage: string }[] }[];
}

test.describe.configure({ mode: "serial" });

let boss: BrowserContext;
let board: Page;
let guest: BrowserContext;
let pat: Placed;

test.beforeAll(async ({ browser }) => {
  boss = await staff(browser);
  await startNight(boss.request);
  board = await boss.newPage();
  await board.goto("/staff");
  await expect(board.locator(".daybar")).toBeVisible();
  guest = await browser.newContext();
});

test.afterAll(async () => {
  await boss?.close();
  await guest?.close();
});

const orderOnBoard = (name: string) => board.locator(".order", { hasText: name });

test("the practice site is open for online orders tonight", async () => {
  const config = await call<{ practice: boolean; onlineOrdering: boolean; payment: { mode: string } }>(guest.request, "/api/order/config");
  expect(config.practice).toBe(true);
  expect(config.onlineOrdering).toBe(true);
  expect(config.payment.mode).toBe("practice");

  const times = await call<{ open: boolean; days: { date: string; blocks: number[] }[] }>(guest.request, "/api/order/times?pies=2");
  expect(times.open).toBe(true);
  expect(times.days[0].date).toBe(FRIDAY);
  expect(times.days[0].blocks).toContain(at(19, 0));
  // Nothing can be ordered for a time that has already gone by.
  expect(Math.min(...times.days[0].blocks)).toBeGreaterThan(at(16, 30));
});

test("a customer orders two pies, tips, and pays with the test card", async () => {
  const pepperoni = { ...plainPie, toppings: [{ name: "Pepperoni", portion: "whole" }] };
  pat = await call<Placed>(guest.request, "/api/order", orderBody({ items: [plainPie, pepperoni], tipCents: 500 }));
  expect(pat.date).toBe(FRIDAY);
  expect(pat.time).toBe(at(19, 0));

  const { order } = await call<{ order: CustomerOrder }>(guest.request, `/api/order/${pat.code}?k=${pat.token}`);
  expect(order.status).toBe("open");
  expect(order.paid).toBe(true);
  expect(order.tip).toBe(500);
  expect(order.total).toBe(order.subtotal + 500);
  expect(order.canCancel).toBe(true);
  expect(order.progress).toEqual({ pies: 2, inOven: 0, out: 0 });
});

test("nobody else can open the order without its link", async ({ browser }) => {
  const stranger = await browser.newContext();
  const answer = await refused(stranger.request, `/api/order/${pat.code}?k=not-the-key`);
  expect(answer.status).toBe(404);
  await stranger.close();
});

test("the customer is sent a confirmation", async ({ browser }) => {
  // Seen by an employee: only an admin on a practice site that sends no email sees the links whole.
  const employee = await staff(browser, "kitchen");
  const { emails } = await call<{ emails: { to: string; subject: string; body: string }[] }>(employee.request, "/api/staff/emails");
  await employee.close();
  const email = emails.find((entry) => entry.to === "pat@example.com");
  expect(email, "confirmation for pat@example.com").toBeTruthy();
  expect(email!.body).toContain("7:00");
  expect(email!.body).toContain(pat.code);
  // Staff can read the email, but not the private key in the customer's link.
  expect(email!.body).not.toContain(pat.token);
});

test("the order shows on the kitchen board, marked paid online", async () => {
  const order = orderOnBoard("Pat Tester");
  await expect(order).toBeVisible();
  await expect(order.locator(".chip.ol")).toBeVisible();
  await expect(order.locator(".chip.paid")).toBeVisible();
  await expect(order.locator(".row")).toHaveCount(2);
});

test("tapping the same card twice does not order twice", async () => {
  const body = orderBody({ name: "Dana Double", email: "dana@example.com", block: at(19, 30) });
  const first = await call<Placed>(guest.request, "/api/order", body);
  // The second tap gets the same order back, not a second one.
  const second = await call<Placed>(guest.request, "/api/order", body);
  expect(second.code).toBe(first.code);
  expect(second.token).toBe(first.token);
  await expect(orderOnBoard("Dana Double")).toHaveCount(1);
});

test("a declined card places no order", async () => {
  const answer = await refused(guest.request, "/api/order", orderBody({ name: "Declan Declined", sourceId: DECLINED_CARD }));
  expect(answer.status).toBe(402);
  expect(answer.error).toContain("declined");
  const day = await call<Board>(boss.request, `/api/staff/board?date=${FRIDAY}`);
  expect(day.orders.some((order) => order.name === "Declan Declined")).toBe(false);
});

test("an order with a wrong price or a made-up item is refused", async () => {
  const slice = await refused(guest.request, "/api/order", orderBody({ items: [{ type: "slice", quantity: 1, toppings: [], notes: [] }] }));
  expect(slice.status).toBe(400);
  const tooMany = await refused(guest.request, "/api/order", orderBody({ items: [{ ...plainPie, quantity: 11 }] }));
  expect(tooMany.status).toBe(400);
});

test("the kitchen stamps a pie into the oven and the customer can no longer cancel", async () => {
  const order = orderOnBoard("Pat Tester");
  const stamp = order.locator(".stamp.in").first();
  await stamp.click();
  await expect(stamp).toHaveClass(/\bon\b/);

  const { order: seen } = await call<{ order: CustomerOrder }>(guest.request, `/api/order/${pat.code}?k=${pat.token}`);
  expect(seen.progress.inOven).toBe(1);
  expect(seen.canCancel).toBe(false);
  const answer = await refused(guest.request, `/api/order/${pat.code}`, { action: "cancel", k: pat.token });
  expect(answer.status).toBeGreaterThanOrEqual(400);
});

test("both pies come out and the order is finished", async () => {
  const order = orderOnBoard("Pat Tester");
  await order.locator(".stamp.in").nth(1).click();
  await order.locator(".stamp.out").nth(0).click();
  await order.locator(".stamp.out").nth(1).click();
  await expect(order.locator(".stamp.out.on")).toHaveCount(2);
  await expect(order).toHaveClass(/\bdone\b/);

  const { order: seen } = await call<{ order: CustomerOrder }>(guest.request, `/api/order/${pat.code}?k=${pat.token}`);
  expect(seen.progress).toEqual({ pies: 2, inOven: 0, out: 2 });
});

test("staff type a phone order in shorthand and it joins the board", async () => {
  const entry = board.getByLabel("Type an order in shorthand");
  // Typed in a hurry with no spaces round the slash, it is still two pies, and a half stays a half.
  await entry.fill("P 1/2 pep/P mush 715 Zielinski");
  await expect(board.locator(".preview")).toContainText("2 items");
  await entry.fill("P 1/2 pep / Mp ga 715 Zielinski");
  await expect(board.locator(".preview")).toContainText("Zielinski");
  await board.getByRole("button", { name: "Add" }).click();
  const order = orderOnBoard("Zielinski");
  await expect(order).toBeVisible();
  await expect(order.locator(".row")).toHaveCount(2);
  // A phone order is paid at the register, so the board shows what is owed.
  await expect(order.locator(".chip.due")).toBeVisible();
});

test("two orders with the same pickup number are tagged so the counter asks for the name", async () => {
  await expect(orderOnBoard("Zielinski").locator(".chip.shared")).toHaveCount(0);
  await board.getByLabel("Type an order in shorthand").fill("P mush 715 Abbott");
  await expect(board.locator(".preview")).toContainText("Abbott");
  await board.getByRole("button", { name: "Add" }).click();
  await expect(orderOnBoard("Abbott").locator(".chip.shared")).toHaveText("SHARED, ASK NAME");
  await expect(orderOnBoard("Zielinski").locator(".chip.shared")).toBeVisible();
});

test("a second screen in the kitchen sees the same board without reloading", async () => {
  const second = await boss.newPage();
  await second.goto("/staff");
  await expect(second.locator(".order", { hasText: "Zielinski" })).toBeVisible();

  await call(guest.request, "/api/order", orderBody({ name: "Lee Late", email: "lee@example.com", block: at(20, 0) }));
  // Both screens pick the new order up on their own within a few seconds.
  await expect(second.locator(".order", { hasText: "Lee Late" })).toBeVisible();
  await expect(orderOnBoard("Lee Late")).toBeVisible();
  await second.close();
});

test("a customer who ordered well ahead cancels and gets the money back", async () => {
  const placed = await call<Placed>(guest.request, "/api/order", orderBody({ name: "Casey Cancel", email: "casey@example.com", block: at(20, 30), tipCents: 200 }));
  await expect(orderOnBoard("Casey Cancel")).toBeVisible();

  const { order } = await call<{ order: CustomerOrder }>(guest.request, `/api/order/${placed.code}`, { action: "cancel", k: placed.token });
  expect(order.status).toBe("cancelled");
  expect(order.refunded).toBe(order.total);
  await expect(orderOnBoard("Casey Cancel")).toHaveCount(0);

  const { emails } = await call<{ emails: { to: string; subject: string }[] }>(boss.request, "/api/staff/emails");
  expect(emails.filter((email) => email.to === "casey@example.com")).toHaveLength(2);
});

test("a boss refunds part of an order; the kitchen login may not", async ({ browser }) => {
  const day = await call<Board>(boss.request, `/api/staff/board?date=${FRIDAY}`);
  const lee = day.orders.find((order) => order.name === "Lee Late")!;

  const kitchen = await staff(browser, "kitchen");
  const answer = await refused(kitchen.request, `/api/staff/orders/${lee.id}`, { action: "refund", amountCents: 300, alreadyRefunded: 0 });
  expect(answer.status).toBe(403);
  await kitchen.close();

  const { order } = await call<{ order: { refunded: number; total: number } }>(boss.request, `/api/staff/orders/${lee.id}`, { action: "refund", amountCents: 300, alreadyRefunded: 0 });
  expect(order.refunded).toBe(300);

  // The same press arriving again, late, pays nothing more.
  const again = await refused(boss.request, `/api/staff/orders/${lee.id}`, { action: "refund", amountCents: 300, alreadyRefunded: 0 });
  expect(again.status).toBe(409);
});

test("pausing online orders stops new ones until it is lifted", async () => {
  await board.getByRole("button", { name: "Pause online orders" }).click();
  await expect(board.getByRole("button", { name: /Online orders paused/ })).toBeVisible();
  const paused = await call<{ days: { date: string; blocks: number[] }[] }>(guest.request, "/api/order/times?pies=1");
  expect(paused.days[0].blocks).toHaveLength(0);
  const answer = await refused(guest.request, "/api/order", orderBody({ name: "Too Late" }));
  expect(answer.status).toBeGreaterThanOrEqual(400);

  await board.getByRole("button", { name: /Online orders paused/ }).click();
  await expect(board.getByRole("button", { name: "Pause online orders" })).toBeVisible();
  const open = await call<{ days: { blocks: number[] }[] }>(guest.request, "/api/order/times?pies=1");
  expect(open.days[0].blocks.length).toBeGreaterThan(0);
});

test("the sales report for the night adds up", async () => {
  const report = await call<{ totals: { orders: number; pies: number; sales: number; tips: number; refunds: number; online: number; cancelled: number } }>(
    boss.request,
    `/api/staff/reports?from=${FRIDAY}&to=${FRIDAY}`,
  );
  const day = await call<Board>(boss.request, `/api/staff/board?date=${FRIDAY}`);
  const typed = ["Pat Tester", "Dana Double", "Lee Late", "Zielinski"];
  for (const name of typed) expect(day.orders.some((order) => order.name === name), `${name} on the board`).toBe(true);

  expect(report.totals.cancelled).toBe(1);
  expect(report.totals.tips).toBeGreaterThanOrEqual(500);
  expect(report.totals.orders).toBe(day.orders.filter((order) => order.status !== "cancelled").length);
});

test("the kitchen login sees the board but not the bosses' screens", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, "kitchen");
  await expect(page.locator(".order", { hasText: "Zielinski" })).toBeVisible();
  expect((await refused(context.request, "/api/staff/reports")).status).toBe(403);
  expect((await refused(context.request, "/api/staff/logins")).status).toBe(403);
  expect((await refused(context.request, "/api/staff/settings", { season: { closed: true } })).status).toBe(403);
  await context.close();
});

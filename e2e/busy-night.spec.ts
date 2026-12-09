import { expect, test } from "@playwright/test";
import { at, call, FRIDAY, signIn, staff, startNight } from "./helpers";

/**
 * The practice night that runs by itself: pretend customers order and a
 * pretend kitchen makes the pies, while the board is watched in a browser.
 */

interface Board {
  now: { minutes: number };
  orders: { status: string; items: { pies: number; stage: string }[] }[];
}

function count(day: Board) {
  const pies = day.orders.flatMap((order) => order.items.filter((item) => item.pies > 0));
  return {
    orders: day.orders.length,
    waiting: pies.filter((item) => item.stage === "waiting").length,
    inOven: pies.filter((item) => item.stage === "in").length,
    out: pies.filter((item) => item.stage === "out").length,
  };
}

test.describe.configure({ mode: "serial" });

test("a busy Friday is already in full swing at quarter past six", async ({ browser }) => {
  const boss = await staff(browser);
  await startNight(boss.request, { scenario: "busy", minutes: at(18, 15), live: true });
  const day = await call<Board>(boss.request, `/api/staff/board?date=${FRIDAY}`);
  const totals = count(day);
  // Plenty of orders, with pies at every stage at once.
  expect(totals.orders).toBeGreaterThan(40);
  expect(totals.waiting).toBeGreaterThan(5);
  expect(totals.inOven).toBeGreaterThan(0);
  expect(totals.out).toBeGreaterThan(20);
  await boss.close();
});

test("the board keeps moving while staff watch it", async ({ page }) => {
  await signIn(page);
  await expect(page.locator(".block.is-now")).toBeVisible();
  const before = count(await call<Board>(page.request, `/api/staff/board?date=${FRIDAY}`));

  // Speed the pretend clock up: half an hour goes by in about half a minute.
  await call(page.request, "/api/practice", { action: "clock", running: true, speed: 60 });
  await expect
    .poll(async () => count(await call<Board>(page.request, `/api/staff/board?date=${FRIDAY}`)).out, { timeout: 30_000, intervals: [2_000] })
    .toBeGreaterThan(before.out + 5);
  await call(page.request, "/api/practice", { action: "clock", running: false });

  const after = count(await call<Board>(page.request, `/api/staff/board?date=${FRIDAY}`));
  expect(after.orders).toBeGreaterThan(before.orders);
  // The screen shows what the server has, without anyone reloading it.
  await expect(page.locator(".stamp.out.on")).toHaveCount(after.out);
});

test("jumping ahead to closing time finishes the night", async ({ browser }) => {
  const boss = await staff(browser);
  for (let i = 0; i < 2; i += 1) await call(boss.request, "/api/practice", { action: "jump", minutes: 120 });
  const day = await call<Board>(boss.request, `/api/staff/board?date=${FRIDAY}`);
  const totals = count(day);
  expect(day.now.minutes).toBeGreaterThan(at(21, 0));
  expect(totals.waiting).toBe(0);
  expect(totals.inOven).toBe(0);
  expect(totals.orders).toBeGreaterThan(100);

  // A boss can put the site back on the real clock and clear the pretend orders.
  await call(boss.request, "/api/practice", { action: "realTime" });
  await call(boss.request, "/api/practice", { action: "reset" });
  const empty = await call<Board>(boss.request, `/api/staff/board?date=${FRIDAY}`);
  expect(empty.orders).toHaveLength(0);
  await boss.close();
});

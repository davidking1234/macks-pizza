import { expect, test } from "@playwright/test";
import { call, FRIDAY, signIn, staff } from "./helpers";

/** The bosses' screens: practice night, settings, logins, reports, table codes. */

test.describe.configure({ mode: "serial" });

const screens = [
  { path: "/staff/settings", heading: "Sold out today" },
  { path: "/staff/emails", heading: "Emails to customers" },
  { path: "/staff/reports", heading: "Reports" },
  { path: "/staff/tables", heading: "Table codes" },
  { path: "/staff/logins", heading: "Logins" },
  { path: "/staff/practice", heading: /practice night/i },
  { path: "/staff/account", heading: "My password" },
];

test("a boss can open every staff screen without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${page.url()}: ${message.text()}`);
  });
  await signIn(page);
  await page.goto("/staff/orders");
  await expect(page.getByLabel("Choose a day")).toBeVisible();
  for (const screen of screens) {
    await page.goto(screen.path);
    await expect(page.getByRole("heading", { name: screen.heading }).first(), screen.path).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("a boss starts a busy Friday from the practice screen", async ({ page }) => {
  await signIn(page);
  await call(page.request, "/api/practice", { action: "reset" });
  await page.goto("/staff/practice");
  await page.getByRole("button", { name: /Friday 6:15 PM, busy/ }).click();
  await page.getByRole("button", { name: "Start the practice night" }).click();
  await expect(page.getByRole("heading", { name: "The practice night now" })).toBeVisible();
  await expect(page.getByText("6:15 PM").first()).toBeVisible();

  const state = await call<{ sim: { scenario: string } | null; now: { date: string; pretend: boolean } }>(page.request, "/api/practice");
  expect(state.sim?.scenario).toBe("busy");
  expect(state.now).toMatchObject({ date: FRIDAY, pretend: true });

  // The board is full of made-up orders.
  await page.getByRole("link", { name: "Order board", exact: true }).click();
  await expect(page.locator(".block.is-now")).toBeVisible();
  expect(await page.locator(".order").count()).toBeGreaterThan(40);

  // Pause it so the rest of the tests see a still night.
  await call(page.request, "/api/practice", { action: "update", autoOrders: false, autoKitchen: false });
  await call(page.request, "/api/practice", { action: "clock", running: false });
});

test("going from one staff screen to another never blanks the page", async ({ page }) => {
  await signIn(page);
  await page.goto("/staff");
  await expect(page.locator(".order").first()).toBeVisible();
  // Count every moment at which the row of screen links is not on show.
  await page.evaluate(() => {
    const seen = window as unknown as { blanks: number };
    seen.blanks = 0;
    new MutationObserver(() => {
      const shown = [...document.querySelectorAll(".staff .nav")].some((nav) => nav.getClientRects().length > 0);
      if (!shown) seen.blanks += 1;
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  let asked = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/staff/me") asked += 1;
  });
  const nav = page.getByRole("navigation", { name: "Staff screens" });
  for (const name of ["Orders", "Settings", "Emails", "Reports", "Table codes", "Logins", "Practice night", "My password", "Orders"]) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  }
  // Coming back to the board finds the current time again.
  await nav.getByRole("link", { name: "Order board", exact: true }).click();
  await expect(page.locator(".block.is-now")).toBeInViewport();
  await nav.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Orders", exact: true })).toHaveAttribute("aria-current", "page");
  // Orders was seen a moment ago, so its list is there at once.
  await expect(page.locator(".orders-table")).toBeVisible({ timeout: 100 });
  // And the board, kept behind it, is still at the current time.
  await nav.getByRole("link", { name: "Order board", exact: true }).click();
  await expect(page.locator(".block.is-now")).toBeInViewport();
  expect(await page.evaluate(() => (window as unknown as { blanks: number }).blanks)).toBe(0);
  // Who is signed in is not asked again on every screen (Orders and Reports ask the time).
  expect(asked).toBeLessThanOrEqual(5);
});

test("marking a topping sold out takes it off online ordering at once", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/staff/settings");
  const soldOut = page.locator("#sold-out");
  await soldOut.getByText("Anchovies", { exact: true }).click();
  await expect(soldOut.getByText("1 marked sold out.")).toBeVisible();

  const guest = await browser.newContext();
  const config = await call<{ soldOut: string[] }>(guest.request, "/api/order/config");
  expect(config.soldOut).toHaveLength(1);

  await soldOut.getByRole("button", { name: "Clear all" }).click();
  await expect(soldOut.getByText("Nothing is marked sold out.")).toBeVisible();
  expect((await call<{ soldOut: string[] }>(guest.request, "/api/order/config")).soldOut).toHaveLength(0);
  await guest.close();
});

test("lowering the most pies below the sharing number brings that down with it", async ({ page }) => {
  await signIn(page);
  await page.goto("/staff/settings");
  const pies = page.locator("#pies");
  await pies.getByLabel("Friday most pies").fill("10");
  await pies.getByRole("button", { name: "Save" }).click();
  await expect(pies.getByText("Friday now shares numbers until 10 too")).toBeVisible();
  await expect(pies.getByLabel("Friday share numbers until")).toHaveValue("10");

  // A sharing number typed above the most pies is still refused.
  await pies.getByLabel("Friday share numbers until").fill("12");
  await pies.getByRole("button", { name: "Save" }).click();
  await expect(pies.getByRole("alert")).toContainText("cannot be more than the most pies");

  // Put Friday back.
  await pies.getByLabel("Friday most pies").fill("20");
  await pies.getByLabel("Friday share numbers until").fill("15");
  await pies.getByRole("button", { name: "Save" }).click();
  await expect(pies.getByRole("status")).toContainText("Saved");
});

test("a new employee gets a passcode and must choose a password", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/staff/logins");
  const form = page.locator("form", { hasText: "Add a login" });
  await form.getByLabel("Name", { exact: true }).fill("Sam Newhire");
  await form.getByLabel(/^Username/).fill("sam");
  await form.getByRole("button", { name: "Add the login" }).click();
  const passcode = (await page.locator(".passcode").innerText()).trim();
  expect(passcode).toMatch(/^[a-z]+-\d{4}-[a-z]+-[a-z]+$/);

  const context = await browser.newContext();
  const sam = await context.newPage();
  await sam.goto("/staff");
  await sam.getByLabel("Username").fill("sam");
  await sam.getByLabel("Password").fill(passcode);
  await sam.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(sam.getByRole("heading", { name: "Welcome, Sam" })).toBeVisible();
  // Until Sam chooses a password, the passcode opens nothing else.
  expect((await context.request.get("/api/staff/board")).status()).toBe(403);
  await sam.getByLabel("The temporary password you were given").fill(passcode);
  await sam.getByLabel("New password", { exact: true }).fill("pepperoni-slice-9");
  await sam.getByLabel("New password again").fill("pepperoni-slice-9");
  await sam.getByRole("button", { name: "Save and continue" }).click();
  await expect(sam.locator(".daybar")).toBeVisible();

  // An employee sees the board, and the bosses' screens say no.
  await sam.goto("/staff/reports");
  await expect(sam.getByRole("heading", { name: "Admins only" })).toBeVisible();
  await context.close();
});

test("a boss can look at the screens as an employee and come back", async ({ browser }) => {
  const boss = await staff(browser);
  await call(boss.request, "/api/staff/role", { role: "employee" });
  expect((await boss.request.get("/api/staff/reports")).status()).toBe(403);
  await call(boss.request, "/api/staff/role", { role: null });
  expect((await boss.request.get("/api/staff/reports")).status()).toBe(200);
  await boss.close();
});

test("the report and the order history agree with the board", async ({ browser, page }) => {
  const boss = await staff(browser);
  const day = await call<{ orders: { status: string }[] }>(boss.request, `/api/staff/board?date=${FRIDAY}`);
  const report = await call<{ totals: { orders: number; sales: number } }>(boss.request, `/api/staff/reports?from=${FRIDAY}&to=${FRIDAY}`);
  const history = await call<{ orders: unknown[] }>(boss.request, `/api/staff/orders?date=${FRIDAY}`);
  const live = day.orders.filter((order) => order.status !== "cancelled").length;
  expect(report.totals.orders).toBe(live);
  expect(history.orders.length).toBe(day.orders.length);
  expect(report.totals.sales).toBeGreaterThan(0);

  await signIn(page);
  await page.goto("/staff/reports");
  await expect(page.getByText(String(report.totals.orders), { exact: true }).first()).toBeVisible();
  await boss.close();
});

test("there is a printable code for every table and the counter", async ({ page }) => {
  await signIn(page);
  await page.goto("/staff/tables");
  await expect(page.locator(".code-card")).toHaveCount(17);
  await expect(page.locator(".code-card svg.code").first()).toBeVisible();
});

test.afterAll(async ({ browser }) => {
  const boss = await staff(browser);
  await call(boss.request, "/api/practice", { action: "realTime" });
  await call(boss.request, "/api/practice", { action: "reset" });
  await boss.close();
});

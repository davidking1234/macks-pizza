import { expect, test, type APIRequestContext } from "@playwright/test";
import { at, call, FRIDAY, orderBody, password, refused, signIn, startNight } from "./helpers";

async function add(request: APIRequestContext, text: string) {
  const { order } = await call<{ order: { id: string; items: { id: string }[] } }>(request, "/api/staff/orders", { date: FRIDAY, text });
  return order;
}

test.beforeEach(async ({ request }) => {
  // This separate register stays online while the kitchen tablet loses Wi-Fi.
  await call(request, "/api/staff/login", { username: "david", password });
  // Start before simulated arrivals, then jump forward with new arrivals and
  // auto-stamping off. Every ticket at 6:30 belongs to this rehearsal.
  await startNight(request, { minutes: at(11) });
  await call(request, "/api/practice", { action: "jump", minutes: 240 });
  await call(request, "/api/practice", { action: "jump", minutes: 210 });
});

test("the kitchen keeps the last board read-only and recovers stamps, orders and practice time", async ({ page, request, context }) => {
  const order = await add(request, "P pep / P mush 640 Easton");
  await signIn(page, "kitchen");
  const ticket = page.locator(".board .order", { hasText: "Easton" });
  const firstIn = ticket.getByRole("button", { name: "P pep: in the oven" });
  const firstOut = ticket.getByRole("button", { name: "P pep: out of the oven" });
  const entry = page.getByLabel("Type an order in shorthand");
  const submit = page.getByRole("button", { name: "Add", exact: true });
  await expect(firstIn).toBeEnabled();
  await expect(page.getByRole("button", { name: "Print open orders" })).toHaveCount(0);
  await expect(page.locator(".paper-orders")).toHaveCount(0);
  expect((await refused(page.request, "/api/staff/settings", { pickupLeadMinutes: 30 })).status).toBe(403);

  await firstIn.click();
  await expect(firstIn).toHaveAttribute("aria-pressed", "true");
  await expect(firstOut).toBeEnabled();
  await entry.fill("P Janeway");
  await expect(page.locator(".preview")).toContainText("#641");
  await expect(submit).toBeEnabled();

  await context.setOffline(true);
  const outage = page.getByRole("alert").filter({ hasText: "Updates stopped" });
  await expect(outage).toContainText("6:30 PM");
  await expect(outage).toContainText(/paper/i);
  await expect(ticket).toBeVisible();
  await expect(firstIn).toHaveAttribute("aria-pressed", "true");
  await expect(firstOut).toBeDisabled();
  await expect(ticket.getByRole("button", { name: /Open order/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Pause online orders" })).toBeDisabled();
  await expect(submit).toBeDisabled();
  await expect(page.locator(".preview")).not.toContainText("#641");

  await call(request, "/api/practice", { action: "jump", minutes: 7 });
  await call(request, `/api/staff/items/${order.items[0].id}`, { stage: "out", expected: "in" });
  await call(request, "/api/order", orderBody({ name: "Robin Oakes", block: at(18, 50) }));
  const arrived = page.locator(".board .order", { hasText: "Robin Oakes" });
  await expect(arrived).toHaveCount(0);
  await expect(firstOut).toHaveAttribute("aria-pressed", "false");

  await context.setOffline(false);
  await expect(arrived).toBeVisible();
  await expect(outage).toHaveCount(0);
  await expect(firstOut).toHaveAttribute("aria-pressed", "true");
  await expect(ticket).not.toContainText("PIES OUT"); // The second pie is still waiting.
  await expect(entry).toHaveValue("P Janeway");
  await expect(page.locator(".preview")).toContainText("#647");
  await expect(submit).toBeEnabled();

  // No other board change. The lightweight poll must still refresh the quote.
  await call(request, "/api/practice", { action: "jump", minutes: 1 });
  await expect(page.locator(".preview")).toContainText("#648");
  await firstOut.click(); // Undo the accidental OUT.
  await expect(firstOut).toHaveAttribute("aria-pressed", "false");
  await expect(firstIn).toHaveAttribute("aria-pressed", "true");
});

test("a manager can print undelivered orders even when the kitchen hides finished pies", async ({ page, request, context }) => {
  const ready = await add(request, "P pep / Salad 640 Easton (609) 555-0100");
  await call(request, `/api/staff/items/${ready.items[0].id}`, { stage: "in", expected: "waiting" });
  await call(request, `/api/staff/items/${ready.items[0].id}`, { stage: "out", expected: "in" });
  await add(request, "P 641 Norris pd");
  const collected = await add(request, "P 642 Graham pd");
  await call(request, `/api/staff/orders/${collected.id}`, { action: "done" });
  const canceled = await add(request, "P 643 Powell");
  await call(request, `/api/staff/orders/${canceled.id}`, { action: "cancel" });

  await call(page.request, "/api/staff/login", { username: "david", password });
  await call(page.request, "/api/staff/role", { role: "manager" });
  await page.goto("/staff");
  await expect(page.getByRole("button", { name: "Print open orders" })).toBeVisible();
  const readyTicket = page.locator(".board .order", { hasText: "Easton" });
  await expect(readyTicket).toContainText("PIES OUT");
  await page.getByRole("button", { name: "Hide finished" }).click();
  await expect(readyTicket).toHaveCount(0);
  await page.getByRole("button", { name: "Side by side" }).click();

  const paper = page.locator(".paper-orders");
  await expect(paper).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(paper).toBeVisible();
  await expect(page.locator(".board")).toBeHidden();
  await expect(page.locator(".entry")).toBeHidden();
  await expect(paper).toContainText("PRACTICE");
  await expect(paper).toContainText("6:30 PM");
  await expect(paper.locator("article")).toHaveCount(2);
  const handoff = paper.locator("article", { hasText: "Easton" });
  await expect(handoff).toContainText("$43");
  await expect(handoff).toContainText("✓ IN ✓ OUT");
  await expect(handoff).toContainText("Salad □ Packed");
  await expect(paper.locator("article", { hasText: "Norris" })).toContainText("PAID");
  await expect(paper).not.toContainText(/Graham|Powell|609|555/);

  await context.setOffline(true);
  await expect(paper).toContainText("UPDATES STOPPED");
  await expect(handoff).toBeVisible();
  await context.setOffline(false);
  await expect(paper).not.toContainText("UPDATES STOPPED");
});

test("a corrected phone order survives a lost reply without a second ticket", async ({ page, request }) => {
  await signIn(page, "kitchen");
  const entry = page.getByLabel("Type an order in shorthand");
  await entry.fill("P 1/2 pep 535 DUMMY ORDER");
  await expect(page.locator(".preview")).toContainText("has passed");
  const submit = page.getByRole("button", { name: "Add", exact: true });
  await expect(submit).toBeDisabled();
  await page.getByRole("button", { name: "Use 6:40 PM" }).click();
  await expect(entry).toHaveValue("P 1/2 pep 6:40 DUMMY ORDER");
  await expect(page.locator(".preview")).toContainText("$31");

  const keys: string[] = [];
  await page.route("**/api/staff/orders", async route => {
    if (route.request().method() !== "POST") return route.continue();
    keys.push(route.request().postDataJSON().requestId);
    if (keys.length > 1) return route.continue();
    // Let the real server commit, then drop only its reply.
    const saved = await route.fetch();
    expect(saved.ok()).toBe(true);
    await route.abort("failed");
  });
  await submit.click();
  await expect(page.locator(".preview")).toContainText("No answer");
  await expect(entry).not.toBeEditable();
  await expect(page.locator(".board .order", { hasText: "DUMMY ORDER" })).toHaveCount(1);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator(".preview")).toContainText("Saved");
  await expect(entry).toHaveValue("");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  const day = await call<{ orders: { time: number; name: string; total: number }[] }>(request, "/api/staff/board");
  expect(day.orders).toHaveLength(1);
  expect(day.orders[0]).toMatchObject({ time: at(18, 40), name: "DUMMY ORDER", total: 3100 });
});

test("a full block needs deliberate phone approval but still takes a booth and a walk-in", async ({ page, request }) => {
  await add(request, "19 P 640 Merrick");
  await signIn(page, "kitchen");
  const entry = page.getByLabel("Type an order in shorthand");
  const preview = page.locator(".entry .preview");
  const mode = page.getByLabel("Order type");
  const block = page.getByRole("region", { name: "6:40 block", exact: true });
  const review = page.getByRole("button", { name: "Review", exact: true });
  const confirm = page.getByRole("button", { name: "Add over limit", exact: true });
  const submit = page.getByRole("button", { name: "Add", exact: true });

  await entry.fill("3 P Wilson");
  await expect(preview).toContainText("3 pies");
  await expect(preview).toContainText("#645");
  await entry.fill("3 P 642 Wilson");
  await expect(preview).toContainText("22 pies");
  await review.click();
  await expect(confirm).toBeVisible();
  await expect(block).toContainText("19/20 pies");
  // An edit while looking at the warning invalidates the earlier review.
  await entry.fill("3 P 643 Wilson");
  await review.click();
  await confirm.click();
  await expect(block).toContainText("22/20 pies");
  await expect(block).toContainText("Wilson");

  await entry.fill("P 1/2 pep b1");
  await expect(mode).toHaveValue("dineIn");
  await expect(preview).toContainText("Dine-in");
  await expect(preview).toContainText("6:40 PM");
  await submit.click();
  await expect(block).toContainText("23/20 pies");
  await expect(block).toContainText("B1");

  await mode.selectOption("walkIn");
  await entry.fill("P Ward");
  await expect(preview).toContainText("Walk-in");
  await expect(preview).toContainText("6:40 PM");
  await submit.click();
  await expect(block).toContainText("24/20 pies");
  await expect(block).toContainText("Ward");
  await expect(page.locator(".wait-quote")).toContainText("#645");
});

test("a Friday phone quote fills the last free minute and then warns on sharing", async ({ request, page }) => {
  for (const text of ["20 P 640 Smith", "20 P 645 Carter", "20 P 650 Kelly", "P 655 Oakes", "P 656 Flynn", "P 658 Patel", "P 659 Cole"]) {
    await add(request, text);
  }
  await signIn(page, "kitchen");
  const entry = page.getByLabel("Type an order in shorthand");
  const preview = page.locator(".entry .preview");
  await entry.fill("P 1/2 pep Jones");
  await expect(preview).toContainText("#657 · 6:57 PM · ~27 min");
  await expect(preview).toContainText("$31");
  await expect(preview).not.toContainText("SHARED");
  await entry.press("Enter");
  await expect(preview).toContainText("Saved · Jones · Pickup #657");
  await entry.fill("P Rivera");
  await expect(preview).toContainText("#655");
  await expect(preview).toContainText("SHARED, ASK NAME");
  await entry.press("Enter");
  await expect(preview).toContainText("Saved · Rivera · Pickup #655");
  const block = page.getByRole("region", { name: "6:55 block", exact: true });
  await expect(block.getByText("SHARED, ASK NAME")).toHaveCount(2);
  await expect(block).toContainText("6/20 pies");
});

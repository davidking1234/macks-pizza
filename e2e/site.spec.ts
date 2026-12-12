import { expect, test } from "@playwright/test";
import { call, staff, startNight, at } from "./helpers";

/** The public website, and how the settings staff change show up on it. */

const pages = [
  { path: "/", heading: /./ },
  { path: "/menu", heading: /Menu/i },
  { path: "/home-bake-pies", heading: /Home Bake/i },
  { path: "/gallery", heading: /Gallery/i },
  { path: "/terms", heading: /Terms/i },
  { path: "/privacy", heading: /Privacy/i },
];

for (const { path, heading } of pages) {
  test(`${path} loads without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: heading }).first()).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText("8301 3rd Avenue");
    expect(errors).toEqual([]);
  });
}

test("the order page arrives with the menu already in it, before the browser has done anything", async ({ request }) => {
  const html = await (await request.get("/order")).text();
  expect(html).toContain("Order for Pickup");
  expect(html).toContain("Traditional Pie");
  expect(html).not.toContain("Loading");
});

test("the practice site says clearly that it is not the real one", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/practice site/i).first()).toBeVisible();
});

test("menu size works by keyboard and tap on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/menu");
  const traditional = page.getByRole("listitem").filter({ hasText: "Traditional Pie" });
  await expect(traditional).toContainText("$28");
  await page.getByRole("radio", { name: "Large Pie" }).press("ArrowRight");
  await expect(page.getByRole("radio", { name: "My Pie" })).toBeChecked();
  await expect(traditional).toContainText("$15");
  await page.getByRole("radio", { name: "Gluten Free" }).check();
  await expect(traditional).toContainText("$12");
  await expect(page.getByText(/kitchen that uses wheat flour/)).toBeVisible();
});

test("closing for the season shows on the website, and opening brings ordering back", async ({ browser, page }) => {
  const boss = await staff(browser);
  await startNight(boss.request, { minutes: at(10) });
  const { settings } = await call<{ settings: { season: Record<string, unknown> } }>(boss.request, "/api/staff/settings");

  await call(boss.request, "/api/staff/settings", {
    season: { ...settings.season, closed: true, banner: "Closed for the winter. See you in April!" },
  });
  await page.goto("/");
  await expect(page.getByText("Closed for the winter. See you in April!").first()).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Order Online" })).toHaveCount(0);

  await call(boss.request, "/api/staff/settings", { season: { ...settings.season, closed: false, banner: "" } });
  await page.goto("/");
  await expect(page.getByText("Closed for the winter. See you in April!")).toHaveCount(0);
  await expect(page.getByRole("banner").getByRole("link", { name: "Order Online" }).first()).toBeVisible();
  await boss.close();
});

test("changing the opening hours changes them on the website", async ({ browser, page }) => {
  const boss = await staff(browser);
  const { settings } = await call<{ settings: { weeklyHours: unknown[] } }>(boss.request, "/api/staff/settings");
  // Sundays only, 12:15 to 7:45.
  const changed = [{ open: 12 * 60 + 15, close: 19 * 60 + 45 }, ...settings.weeklyHours.slice(1)];

  const answer = await call<{ squareUpdated?: boolean }>(boss.request, "/api/staff/settings", { weeklyHours: changed });
  // The test site has no Square keys, so nothing is sent to Square.
  expect(answer.squareUpdated).toBeFalsy();
  await page.goto("/");
  await expect(page.getByText(/12:15/).first()).toBeVisible();
  await expect(page.getByText(/7:45/).first()).toBeVisible();

  await call(boss.request, "/api/staff/settings", { weeklyHours: settings.weeklyHours });
  await boss.close();
});

test("search engines are kept off the practice site and the staff screens", async ({ page, request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/Disallow: \/\s*$/m);
  await page.goto("/menu");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.goto("/staff");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("a wrong address gets a friendly page with a way back", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Menu" }).first()).toBeVisible();
});

test("every page is sent with the security headers", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("phone navigation leaves room for ordering and closes after visiting the menu", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/order");
  const header = page.getByRole("banner");
  const toggle = page.getByLabel("Site navigation");
  await expect(toggle).toBeVisible();
  expect((await header.boundingBox())!.height).toBeLessThan(130);
  await expect(header.getByRole("link", { name: "Order Online" })).toBeInViewport({ ratio: 1 });
  await toggle.click();
  const menu = header.getByRole("link", { name: "Our Menu" });
  await menu.click();
  await expect(page).toHaveURL(/\/menu$/);
  await expect(menu).toBeHidden();
  await toggle.click();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

import { expect, test } from "@playwright/test";
import { at, call, FRIDAY, password, startNight } from "./helpers";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 740 } });

test.beforeEach(async ({ page }) => {
  await call(page.request, "/api/staff/login", { username: "david", password });
  await startNight(page.request, { minutes: at(11) });
  await call(page.request, "/api/practice", { action: "jump", minutes: 240 });
  await call(page.request, "/api/practice", { action: "jump", minutes: 210 });
  await call(page.request, "/api/staff/orders", { date: FRIDAY, text: "19 P 640 Merrick" });
  await page.goto("/staff");
  await expect(page.locator(".wait-quote")).toContainText("#641");
});

test("the header fits and the typing target never moves when the quote changes", async ({ page }) => {
  const input = page.getByLabel("Type an order in shorthand");
  const preview = page.getByRole("region", { name: "Order preview" });
  for (const [width, height] of [[320, 568], [400, 690], [390, 365], [768, 850], [1280, 780]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("button", { name: "Menu", exact: true })).toHaveCount(width < 1121 ? 1 : 0);
    await input.focus();
    if (height > 430) {
      const controls = page.locator(".board-controls");
      await expect(page.getByRole("button", { name: "Jump to now" })).toBeInViewport();
      await expect(page.locator(".wait-quote b")).toBeInViewport({ ratio: 1 });
      expect(await controls.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect((await page.locator(".board").boundingBox())!.y).toBeLessThan(155);
    }
    await input.fill("");
    const target = await input.boundingBox();
    await input.fill("p 1/2 pep 1/2 sg");
    await expect(preview).toContainText("after each half");
    await expect(preview).not.toContainText("Sg");
    await expect(preview).not.toContainText("$31");
    expect(await input.boundingBox()).toEqual(target);
    await input.pressSequentially("e");
    await expect(preview).toContainText("$34");
    await expect(preview).toContainText("Walk-in");
    expect(await input.boundingBox()).toEqual(target);
    for (const value of ["P 1/2 pep 535 DUMMY ORDER", "P 1/2 pep Jones", "Mp ga / P pep / Gf pep / Salad b1", "3 P 642 Wilson"]) {
      await input.fill(value);
      expect(await input.boundingBox()).toEqual(target);
    }
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expect(page.getByRole("button", { name: "Add over limit" })).toBeInViewport({ ratio: 1 });
    expect(await input.boundingBox()).toEqual(target);
  }
});

test("phone menus, date changes and offline recovery preserve a draft", async ({ page, context }) => {
  const input = page.getByLabel("Type an order in shorthand");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await input.fill("P Jones");
  await menu.click();
  const panel = page.getByRole("dialog", { name: "Staff menu" });
  await expect(panel.getByRole("link", { name: "Orders", exact: true })).toBeVisible();
  await expect(panel.getByLabel("View as")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(menu).toBeFocused();
  const options = page.getByRole("button", { name: "Options" });
  await options.click();
  await page.getByRole("button", { name: "Hide finished" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await options.click();
  await expect(page.getByRole("button", { name: "Hide finished" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: /^Today/ }).click();
  await page.getByRole("button", { name: "Day after" }).click();
  await expect(page.locator(".preview")).toContainText("Return to that day");
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page.locator(".preview")).toContainText("#641");
  await context.setOffline(true);
  await expect(page.locator(".preview")).toContainText("connection");
  await expect(input).toHaveValue("P Jones");
  await context.setOffline(false);
  await expect(page.locator(".preview")).toContainText("#641");
  await menu.click();
  await panel.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(page.locator(".orders-day")).toBeVisible();
  await menu.click();
  await panel.getByRole("link", { name: "Order board", exact: true }).click();
  await expect(input).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("an accidental close keeps the ticket edit and the opener regains focus", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open order 6:40 Merrick" });
  await opener.focus();
  await opener.press("Enter");
  const editor = page.getByRole("dialog", { name: "Order", exact: true });
  const field = editor.getByRole("textbox");
  await expect(field).toBeVisible();
  await expect(editor.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await field.fill("19 P 640 Merrick / Salad");
  page.once("dialog", dialog => dialog.dismiss());
  await page.keyboard.press("Escape");
  await expect(field).toHaveValue("19 P 640 Merrick / Salad");
  page.once("dialog", dialog => dialog.accept());
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await expect(opener).toBeFocused();
});

test("the order type and role have room for their longest label and an inset arrow", async ({ page }) => {
  const type = page.getByLabel("Order type", { exact: true });
  const role = page.getByLabel("View as", { exact: true });
  const input = page.getByLabel("Type an order in shorthand");
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 730 });
    await input.fill("");
    await type.selectOption("walkIn");
    await input.fill("P b1");
    await expect(type).toHaveValue("dineIn");
    if (width < 1121) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(role).toBeVisible();
    for (const picker of [type, role]) {
      const metrics = await picker.evaluate((el: HTMLSelectElement) => {
        const style = getComputedStyle(el);
        const canvas = document.createElement("canvas").getContext("2d")!;
        canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const longest = Math.max(...Array.from(el.options, option => canvas.measureText(option.text).width));
        return {
          space: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          longest,
          arrow: style.backgroundImage,
          position: style.backgroundPosition,
        };
      });
      expect(metrics.arrow).toContain("svg");
      expect(metrics.position).toContain("8px");
      expect(metrics.space).toBeGreaterThanOrEqual(Math.floor(metrics.longest));
    }
    if (width < 1121) await page.keyboard.press("Escape");
  }
});

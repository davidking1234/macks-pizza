import { expect, test, type Locator, type Page } from "@playwright/test";
import { at, call, orderBody, refused, welcome } from "./helpers";

/**
 * The practice site's shared sign-in and the hands-on tour.
 *
 * The long test takes the whole tour the way a person would, pressing the
 * real buttons the tour points at (never the tour's own "Do it for me"), so it fails if a
 * step stops noticing what was done or the tour's card covers the button.
 */

test.describe.configure({ mode: "serial" });

const SHARED = { username: "mackspizza", password: "password" };

async function signInShared(page: Page): Promise<void> {
  await page.goto("/staff");
  // One form, with the shared sign-in already in it, and one button.
  await expect(page.getByText("The sign-in everyone shares")).toBeVisible();
  await expect(page.getByLabel("Sign-in name")).toHaveValue(SHARED.username);
  await expect(page.getByLabel("Password")).toHaveValue(SHARED.password);
  await expect(page.getByRole("button")).toHaveCount(1);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Welcome" })).toBeVisible();
}

const tourCard = (page: Page): Locator => page.getByRole("dialog", { name: "Tour", exact: true });

/** Waits for the tour to reach a step, by the step's heading, and to be pointing at what it wants. */
async function onStep(page: Page, title: string): Promise<void> {
  await expect(tourCard(page).getByRole("heading"), `the tour should have reached "${title}"`).toHaveText(new RegExp(`^(✓ )?${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  // A person reads the card before acting. Without this the test can act in the instant before the step starts watching.
  await expect(tourCard(page)).toHaveAttribute("data-stage", /^(showing|done)$/);
}

/** A step that only explains: read it, press Next. */
async function read(page: Page, title: string): Promise<void> {
  await onStep(page, title);
  await tourCard(page).getByRole("button", { name: "Next", exact: true }).click();
}

/** A step on another screen: the tour asks for it, and the person taps it in the top row. */
async function goTo(page: Page, screen: string): Promise<void> {
  await expect(tourCard(page)).toContainText(`Tap ${screen} in the row of screens`);
  await page.getByRole("navigation", { name: "Staff screens" }).getByRole("link", { name: screen, exact: true }).click();
}

test("the practice site has one shared sign-in, which cannot change its password", async ({ page }) => {
  await signInShared(page);
  await welcome(page, /Go straight to the board/);
  await expect(page.getByRole("dialog", { name: "Welcome" })).toBeHidden();
  await expect(page.locator(".daybar")).toBeVisible();
  await expect(tourCard(page)).toBeHidden();

  // It is an admin, so every screen is there, and the tour has its own.
  const nav = page.getByRole("navigation", { name: "Staff screens" });
  await expect(nav.getByRole("link", { name: "Logins" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Tour" })).toBeVisible();

  await nav.getByRole("link", { name: "My password" }).click();
  await expect(page.getByText("Everyone trying the practice site uses it")).toBeVisible();
  await expect(page.getByLabel("New password", { exact: true })).toHaveCount(0);
  const answer = await refused(page.request, "/api/staff/password", { current: SHARED.password, next: "something-else-9" });
  expect(answer.status).toBe(400);

  // A wrong password is still refused.
  const other = await page.context().browser()!.newContext();
  expect((await refused(other.request, "/api/staff/login", { username: SHARED.username, password: "wrong" })).status).toBe(401);
  await other.close();
});

test("the whole tour, done by hand", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${page.url()}: ${message.text()}`);
  });

  await signInShared(page);
  await welcome(page, /Take the tour/);
  const card = tourCard(page);
  await expect(card).toBeVisible({ timeout: 30_000 });

  // 1. The order board
  await read(page, "This is the order board");
  await expect(page.locator(".bar .clock")).toHaveText("6:15 PM");
  await read(page, "Five-minute blocks");
  await read(page, "One order");
  await read(page, "The score at the top");

  // 2. Take a phone order
  await onStep(page, "The phone rings");
  await page.getByLabel("Type an order in shorthand").fill("P pep / P 1/2 mush 640 Rivera");
  await onStep(page, "Check it, then add it");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await read(page, "It is on the board");
  await read(page, "More shorthand");

  // 3. In the oven, out of the oven
  const rivera = page.locator(".board .order", { hasText: "Rivera" });
  const pepIn = rivera.getByRole("button", { name: "P pep: in the oven" });
  const pepOut = rivera.getByRole("button", { name: "P pep: out of the oven" });
  await onStep(page, "The pie goes in");
  await pepIn.click();
  await onStep(page, "The pie comes out");
  await pepOut.click();
  await onStep(page, "Tapped the wrong one?");
  await pepOut.click();
  await onStep(page, "Finish the order");
  await pepOut.click();
  await rivera.getByRole("button", { name: "P ½ mush: in the oven" }).click();
  await rivera.getByRole("button", { name: "P ½ mush: out of the oven" }).click();

  // 4. Change an order
  await onStep(page, "They call back");
  await rivera.getByRole("button", { name: /^Open order 6:40 Rivera/ }).click();
  await onStep(page, "Add to the order");
  const drawer = page.getByRole("dialog", { name: "Order" });
  await drawer.getByRole("textbox").fill("P pep\nP 1/2 mush\n2liter coke\n640 Rivera");
  await onStep(page, "Change the time");
  await drawer.getByRole("textbox").fill("P pep\nP 1/2 mush\n2liter coke\n650 Rivera");
  await onStep(page, "Save it");
  await drawer.getByRole("button", { name: "Save changes" }).click();
  await onStep(page, "They pay at the counter");
  await expect(rivera.locator(".row")).toHaveCount(3);
  await drawer.getByRole("button", { name: "Mark paid" }).click();
  // The cancel button asks first, and "Keep it" changes nothing.
  await onStep(page, "If they cancel");
  await drawer.getByRole("button", { name: "Cancel this order" }).click();
  await expect(drawer.getByText("Take this order off the board?")).toBeVisible();
  await drawer.getByRole("button", { name: "Keep it" }).click();
  await onStep(page, "Hand it over");
  await drawer.getByRole("button", { name: "Done, handed over" }).click();
  await onStep(page, "A finished order");
  await expect(drawer).toBeHidden();
  await expect(rivera.locator(".when")).toHaveText("6:50");
  await expect(rivera.getByText("DONE")).toBeVisible();
  await read(page, "A finished order");

  // 5. Online orders
  await onStep(page, "Hear them arrive");
  await page.getByRole("button", { name: "Sound off" }).click();
  await onStep(page, "Here comes one");
  await card.getByRole("button", { name: "Send one in" }).click();
  await onStep(page, "An online order");
  const dana = page.locator(".board .order", { hasText: "Dana Whitman" });
  await expect(dana.getByText("OL", { exact: true })).toBeVisible();
  await expect(dana.getByText("PAID", { exact: true })).toBeVisible();
  await read(page, "An online order");
  await onStep(page, "Close one busy time");
  await page.locator(".board .block.after-now .online-toggle:not(.closed)").first().click();
  await onStep(page, "Open it again");
  await page.locator(".board .online-toggle.closed").first().click();
  await onStep(page, "Slammed? Pause everything");
  await page.getByRole("button", { name: "Pause online orders" }).click();
  await onStep(page, "Turn it back on");
  await page.getByRole("button", { name: "Online orders paused: turn back on" }).click();

  // 6. Ways to look at the board
  await onStep(page, "Hide what is finished");
  await page.getByRole("button", { name: "Hide finished" }).click();
  await onStep(page, "Bring it back");
  await page.getByRole("button", { name: "Hide finished" }).click();
  await onStep(page, "Side by side");
  await page.getByRole("button", { name: "Side by side" }).click();
  await onStep(page, "And back to the list");
  await page.getByRole("button", { name: "Side by side" }).click();
  await read(page, "Other days");

  // 7. Settings
  await goTo(page, "Settings");
  await read(page, "Settings");
  await onStep(page, "Sold out today");
  const mushrooms = page.locator("#sold-out").getByLabel("Mushrooms", { exact: true });
  await mushrooms.check();
  await onStep(page, "Back in stock");
  await mushrooms.uncheck();
  await read(page, "Pies per block");
  await onStep(page, "A lighter Friday");
  const friday = page.getByLabel("Friday most pies");
  await friday.fill("15");
  await onStep(page, "Save it");
  await page.locator("#pies").getByRole("button", { name: "Save" }).click();
  await onStep(page, "Put it back");
  await friday.fill("20");
  await onStep(page, "Save again");
  await page.locator("#pies").getByRole("button", { name: "Save" }).click();
  await read(page, "Lead times");
  await read(page, "Opening hours");
  await read(page, "Special days");
  await read(page, "The big switches");

  // 8. Find an order, give a refund
  await goTo(page, "Orders");
  await read(page, "Every order, any day");
  await onStep(page, "Find one");
  await page.locator("#orders-q").fill("Whitman");
  await page.getByRole("search").getByRole("button", { name: "Search" }).click();
  await onStep(page, "Open it");
  await page.locator(".orders-table").getByRole("button", { name: "Dana Whitman" }).click();
  await onStep(page, "Refunds and the record");
  await expect(page.getByRole("region", { name: "Refund" })).toBeVisible();
  await read(page, "Refunds and the record");
  await onStep(page, "Close it");
  await page.getByRole("dialog", { name: "Order" }).getByRole("button", { name: "Close" }).click();
  await onStep(page, "Back to the day");
  await page.getByRole("button", { name: "Back to the day" }).click();

  // 9. The office screens
  await goTo(page, "Emails");
  await read(page, "Emails");
  await goTo(page, "Reports");
  await read(page, "Reports");
  await goTo(page, "Table codes");
  await read(page, "Table codes");
  await goTo(page, "Logins");
  await read(page, "Logins");
  await onStep(page, "See what an employee sees");
  await page.getByRole("combobox", { name: "See the site as" }).selectOption("employee");
  await onStep(page, "Fewer screens");
  await expect(page.getByRole("heading", { name: "Admins only" })).toBeVisible();
  await page.getByRole("combobox", { name: "See the site as" }).selectOption("admin");
  await goTo(page, "Practice night");
  await read(page, "Practice nights");

  // 10. Be the customer: someone orders on the website, and it lands on the board.
  await goTo(page, "Order board");
  await onStep(page, "Now order one yourself");
  await expect(card.getByRole("link", { name: "Open the website's order page" })).toHaveAttribute("href", "/order");
  const guest = await browser.newContext();
  await call(guest.request, "/api/order", orderBody({ name: "Terry Tourist", block: at(19, 30) }));
  await guest.close();

  // The tour shows the person their own order before it ends.
  await expect(card.getByRole("heading")).toHaveText("There it is", { timeout: 15_000 });
  await expect(page.locator(".board .order", { hasText: "Terry Tourist" })).toBeInViewport();
  await card.getByRole("button", { name: "Finish", exact: true }).click();

  await expect(page.getByRole("dialog", { name: "The tour is finished" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "That is the whole tour" })).toBeVisible();
  await expect(card).toBeHidden();
  await page.getByRole("button", { name: "Keep exploring" }).click();

  // Everything the tour changed in Settings is back as it was.
  const settings = await call<{ settings: { piesPerBlock: { max: number }[]; soldOut: string[] } }>(page.request, "/api/staff/settings");
  expect(settings.settings.piesPerBlock[5].max).toBe(20);
  expect(settings.settings.soldOut).toEqual([]);

  // The Tour screen knows every chapter is done.
  await page.getByRole("navigation", { name: "Staff screens" }).getByRole("link", { name: "Tour" }).click();
  await expect(page.getByText("You have finished 10 of 10 on this device.")).toBeVisible();
  expect(errors).toEqual([]);
  await call(page.request, "/api/practice", { action: "reset" });
});

test("the tour can be left, picked up again and started at any chapter", async ({ page }) => {
  await signInShared(page);
  await welcome(page, /Take the tour/);
  await read(page, "This is the order board");
  await read(page, "Five-minute blocks");
  await onStep(page, "One order");

  // It survives a reload, in the same place.
  await page.reload();
  await onStep(page, "One order");
  await tourCard(page).getByRole("button", { name: "Back" }).click();
  await onStep(page, "Five-minute blocks");

  await tourCard(page).getByRole("button", { name: "Leave the tour" }).click();
  await expect(tourCard(page)).toBeHidden();

  // Leaving keeps the place: the Tour screen offers to carry on from it.
  await page.getByRole("navigation", { name: "Staff screens" }).getByRole("link", { name: "Tour" }).click();
  await expect(page.getByRole("heading", { name: "Shorthand, to keep by the phone" })).toBeVisible();
  await page.getByRole("button", { name: "Carry on where you left off (chapter 1)" }).click();
  await onStep(page, "Five-minute blocks");

  // Wandering off to another screen and coming back brings the step up again, on screen.
  await page.getByRole("navigation", { name: "Staff screens" }).getByRole("link", { name: "Settings" }).click();
  await expect(tourCard(page)).toContainText("Tap Order board in the row of screens");
  await tourCard(page).getByRole("button", { name: "Take me there" }).click();
  await onStep(page, "Five-minute blocks");
  await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
  await tourCard(page).getByRole("button", { name: "Leave the tour" }).click();

  // A chapter started on its own makes what it needs: here, the phone order nobody typed.
  await page.getByRole("navigation", { name: "Staff screens" }).getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 3: In the oven, out of the oven" }).click();
  await onStep(page, "The pie goes in");
  const rivera = page.locator(".board .order", { hasText: "Rivera" });
  await expect(rivera).toBeVisible();

  // "Do it for me" presses the real button.
  await tourCard(page).getByRole("button", { name: "Do it for me" }).click();
  await onStep(page, "The pie comes out");
  await expect(rivera.getByRole("button", { name: "P pep: in the oven" })).toHaveAttribute("aria-pressed", "true");

  await tourCard(page).getByRole("button", { name: "Leave the tour" }).click();
  await call(page.request, "/api/practice", { action: "reset" });
});

test("two people can take the tour at once, each with their own customer", async ({ page, browser }) => {
  const firstChapters = async (who: Page) => {
    for (const title of ["This is the order board", "Five-minute blocks", "One order", "The score at the top"]) await read(who, title);
    await onStep(who, "The phone rings");
    await tourCard(who).getByRole("button", { name: "Type it for me" }).click();
    await onStep(who, "Check it, then add it");
    await who.locator(".entry").getByRole("button", { name: "Add" }).click();
    await onStep(who, "It is on the board");
  };

  await signInShared(page);
  await welcome(page, /Take the tour/);
  await firstChapters(page);
  await expect(page.locator(".board .order", { hasText: "Rivera" })).toBeVisible();

  // Someone else signs in elsewhere with the same shared sign-in and takes the tour too.
  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await signInShared(other);
  await welcome(other, /Take the tour/);
  await read(other, "This is the order board");
  // The first person's evening was not cleared away.
  await expect(page.locator(".board .order", { hasText: "Rivera" })).toBeVisible();
  for (const title of ["Five-minute blocks", "One order", "The score at the top"]) await read(other, title);
  await onStep(other, "The phone rings");
  await expect(tourCard(other)).toContainText("640 Okafor");
  await tourCard(other).getByRole("button", { name: "Type it for me" }).click();
  await onStep(other, "Check it, then add it");
  await other.locator(".entry").getByRole("button", { name: "Add" }).click();
  await onStep(other, "It is on the board");

  // Each tour follows its own order, and both are on the one board.
  await expect(other.locator(".board .order", { hasText: "Okafor" })).toBeVisible();
  await expect(page.locator(".board .order", { hasText: "Okafor" })).toBeVisible();
  await read(other, "It is on the board");
  await read(other, "More shorthand");
  await onStep(other, "The pie goes in");
  await tourCard(other).getByRole("button", { name: "Do it for me" }).click();
  await onStep(other, "The pie comes out");
  await expect(other.locator(".board .order", { hasText: "Okafor" }).getByRole("button", { name: "P pep: in the oven" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".board .order", { hasText: "Rivera" }).getByRole("button", { name: "P pep: in the oven" })).toHaveAttribute("aria-pressed", "false");

  await elsewhere.close();
  await call(page.request, "/api/practice", { action: "reset" });
});

test("the tour's one button does each step for the person, and leaving halfway puts back what was changed", async ({ page }) => {
  await signInShared(page);
  await welcome(page, /Go straight to the board/);
  const nav = page.getByRole("navigation", { name: "Staff screens" });
  const card = tourCard(page);
  const leave = () => card.getByRole("button", { name: "Leave the tour" }).click();
  /** A step has one way forward besides doing it by hand: the button that does it. */
  const forMe = async (title: string, button = "Do it for me") => {
    await onStep(page, title);
    await expect(card.getByRole("button", { name: /Skip/ })).toHaveCount(0);
    await card.getByRole("button", { name: button, exact: true }).click();
  };

  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 5: Online orders" }).click();
  await forMe("Hear them arrive");
  await forMe("Here comes one", "Send one in");
  await read(page, "An online order");
  await expect(page.getByRole("button", { name: "Sound on" })).toBeVisible();
  await expect(page.locator(".board .order", { hasText: "Dana Whitman" })).toBeVisible();

  // The tour closes one time and opens it again, on the real board.
  await forMe("Close one busy time");
  await onStep(page, "Open it again");
  await expect(page.locator(".board .online-toggle.closed")).toHaveCount(1);
  await forMe("Open it again");
  await onStep(page, "Slammed? Pause everything");
  await expect(page.locator(".board .online-toggle.closed")).toHaveCount(0);

  // Online ordering is paused and the person walks away: it is switched back on.
  await onStep(page, "Slammed? Pause everything");
  await page.getByRole("button", { name: "Pause online orders" }).click();
  await onStep(page, "Turn it back on");
  await leave();
  await expect(page.getByRole("button", { name: "Pause online orders" })).toBeVisible();
  await expect(page.locator(".board .online-toggle.closed")).toHaveCount(0);

  // The same for something marked sold out.
  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 7: Settings" }).click();
  await read(page, "Settings");
  await onStep(page, "Sold out today");
  await page.locator("#sold-out .tick", { hasText: /^Mushrooms$/ }).click();
  await onStep(page, "Back in stock");
  const soldOut = async () => (await call<{ settings: { soldOut: string[] } }>(page.request, "/api/staff/settings")).settings.soldOut;
  await expect.poll(soldOut).toContain("Mushrooms");
  await leave();
  await expect.poll(soldOut).not.toContain("Mushrooms");

  // The last chapter asks the person to order as a customer. The tour will place one for them instead.
  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 10: Be the customer" }).click();
  await forMe("Now order one yourself", "Order one for me");
  await expect(card.getByRole("heading")).toHaveText("There it is", { timeout: 15_000 });
  await expect(card).toContainText("The tour placed this one for you");
  await expect(page.locator(".board .order", { hasText: "Jo Mercer" })).toBeInViewport();
  await card.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "The tour is finished" })).toBeVisible();

  await call(page.request, "/api/practice", { action: "reset" });
});

test("someone who skips the tour can start a busy Friday straight from the welcome", async ({ page }) => {
  await signInShared(page);
  await welcome(page, /Start a busy Friday night/);
  await expect(page.getByRole("dialog", { name: "Welcome" })).toBeHidden({ timeout: 30_000 });
  await expect(tourCard(page)).toBeHidden();
  await expect(page.locator(".bar .clock")).toHaveText(/^6:1\d PM$/);
  await expect(page.locator(".board .order").first()).toBeVisible();
  const practice = await call<{ sim: { scenario: string; autoOrders: boolean; autoKitchen: boolean } }>(page.request, "/api/practice");
  expect(practice.sim).toMatchObject({ scenario: "busy", autoOrders: true, autoKitchen: false });
  await call(page.request, "/api/practice", { action: "reset" });
});

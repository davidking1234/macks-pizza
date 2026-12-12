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
  await expect(page.getByText("are already filled in")).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveValue(SHARED.username);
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

/** A step on another screen: the tour goes there by itself. */
async function arrive(page: Page, path: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

/** A step in two halves says so once the first half is done. */
async function halfway(page: Page, words: string): Promise<void> {
  await expect(tourCard(page).getByRole("status")).toContainText(words);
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

  // 2. Take a phone order
  await onStep(page, "The phone rings");
  await page.getByLabel("Type an order in shorthand").fill("P pep / P 1/2 mush 640 Rivera");
  await onStep(page, "Check it, then add it");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await read(page, "It's on the board");
  await read(page, "More shorthand");

  // 3. Change an order: the customer calls back before anything is baked.
  const rivera = page.locator(".board .order", { hasText: "Rivera" });
  await onStep(page, "They call back");
  await rivera.getByRole("button", { name: /^Open order 6:40 Rivera/ }).click();
  await onStep(page, "Add a Coke, move the time");
  const drawer = page.getByRole("dialog", { name: "Order" });
  await drawer.getByRole("textbox").fill("P pep\nP 1/2 mush 650 Rivera\n2liter coke");
  await onStep(page, "Save it");
  await drawer.getByRole("button", { name: "Save changes" }).click();
  // Cancelling is explained, and nobody is asked to press it.
  await onStep(page, "If they cancel");
  await expect(drawer.getByRole("button", { name: "Cancel this order" })).toBeVisible();
  await read(page, "If they cancel");

  // 4. In the oven, out of the oven
  const pepIn = rivera.getByRole("button", { name: "P pep: in the oven" });
  const pepOut = rivera.getByRole("button", { name: "P pep: out of the oven" });
  await onStep(page, "Into the oven, and out");
  await expect(drawer).toBeHidden();
  await expect(rivera.locator(".when")).toHaveText("6:50");
  await expect(rivera.locator(".row")).toHaveCount(3);
  await pepIn.click();
  await halfway(page, "Now tap OUT");
  await pepOut.click();
  await onStep(page, "Tapped the wrong one?");
  await pepOut.click();
  await onStep(page, "Finish the order");
  await pepOut.click();
  await rivera.getByRole("button", { name: "P ½ mush: in the oven" }).click();
  await rivera.getByRole("button", { name: "P ½ mush: out of the oven" }).click();

  // 5. Pay and hand over
  await onStep(page, "They pay at the counter");
  await rivera.getByRole("button", { name: /^Open order 6:50 Rivera/ }).click();
  await halfway(page, "Now tap Mark paid");
  await drawer.getByRole("button", { name: "Mark paid" }).click();
  await onStep(page, "Hand it over");
  await drawer.getByRole("button", { name: "Done, handed over" }).click();
  await onStep(page, "Hear them arrive");
  await expect(drawer).toBeHidden();
  await expect(rivera.getByText("DONE")).toBeVisible();
  await expect(rivera.getByText("PAID", { exact: true })).toBeVisible();

  // 6. Online orders
  await page.getByRole("button", { name: "Turn sound on" }).click();
  // The tour sends the online order in itself.
  await onStep(page, "An online order");
  const dana = page.locator(".board .order", { hasText: "Dana Whitman" });
  await expect(dana.getByText("OL", { exact: true })).toBeVisible();
  await expect(dana.getByText("PAID", { exact: true })).toBeVisible();
  await read(page, "An online order");
  await onStep(page, "Close a pickup time");
  await page.locator(".board .block.after-now .online-toggle:not(.closed)").first().click();
  await halfway(page, "That time is closed online");
  await page.locator(".board .online-toggle.closed").first().click();
  await onStep(page, "Slammed? Pause everything");
  await page.getByRole("button", { name: "Pause online orders" }).click();
  await halfway(page, "Online ordering is paused");
  await page.getByRole("button", { name: "Online orders paused: turn back on" }).click();

  // 7. Ways to look at the board
  await onStep(page, "Hide what's finished");
  await page.getByRole("button", { name: "Hide finished" }).click();
  await halfway(page, "Finished orders are hidden");
  await page.getByRole("button", { name: "Hide finished" }).click();
  await onStep(page, "Side by side");
  await page.getByRole("button", { name: "Side by side" }).click();
  await halfway(page, "Those are the columns");
  await page.getByRole("button", { name: "Side by side" }).click();
  await read(page, "Other days");

  // 8. Settings. The tour changes screen by itself: nobody is asked to find it.
  await arrive(page, "/staff/settings");
  await read(page, "Settings");
  await onStep(page, "Sold out today");
  const mushrooms = page.locator("#sold-out").getByLabel("Mushrooms", { exact: true });
  await mushrooms.check();
  await halfway(page, "Mushrooms are sold out online");
  await mushrooms.uncheck();
  await onStep(page, "A lighter Friday");
  const friday = page.getByLabel("Friday most pies");
  const savePies = page.locator("#pies").getByRole("button", { name: "Save" });
  await friday.fill("15");
  await halfway(page, "Now tap Save");
  // The card keeps clear of the section it is talking about.
  await expect(savePies).toBeInViewport({ ratio: 1 });
  await savePies.click();
  await onStep(page, "Put it back");
  await friday.fill("20");
  await halfway(page, "Now tap Save");
  await savePies.click();
  await read(page, "The rest of Settings");

  // 9. Find an order, give a refund
  await arrive(page, "/staff/orders");
  await read(page, "Every order, any day");
  await onStep(page, "Find one");
  await expect(card).toContainText("Try Whitman");
  await page.locator("#orders-q").fill("Whitman");
  await page.getByRole("search").getByRole("button", { name: "Search" }).click();
  // The tour opens the order to show the refund.
  await onStep(page, "Refunds and the record");
  await expect(page.getByRole("region", { name: "Refund" })).toBeVisible();
  await read(page, "Refunds and the record");

  // 10. The office screens
  await arrive(page, "/staff/emails");
  await read(page, "Emails");
  await arrive(page, "/staff/reports");
  await read(page, "Reports");
  await arrive(page, "/staff/logins");
  await read(page, "Logins");
  await onStep(page, "See what an employee sees");
  await page.getByRole("combobox", { name: "View as" }).selectOption("employee");
  await halfway(page, "Choose Admin to come back");
  await expect(page.getByRole("heading", { name: "Admins only" })).toBeVisible();
  await page.getByRole("combobox", { name: "View as" }).selectOption("admin");
  await arrive(page, "/staff/practice");
  await read(page, "Practice nights");

  // 11. Be the customer: someone orders on the website, and it lands on the board.
  await arrive(page, "/staff");
  await onStep(page, "Now order one yourself");
  await expect(card.getByRole("link", { name: "Open the customer order page" })).toHaveAttribute("href", "/order");
  const guest = await browser.newContext();
  await call(guest.request, "/api/order", orderBody({ name: "Terry Tourist", block: at(19, 30) }));
  await guest.close();

  // The tour shows the person their own order before it ends.
  await expect(card.getByRole("heading")).toHaveText("There it is", { timeout: 15_000 });
  await expect(page.locator(".board .order", { hasText: "Terry Tourist" })).toBeInViewport();
  await card.getByRole("button", { name: "Finish", exact: true }).click();

  await expect(page.getByRole("dialog", { name: "The tour is finished" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /the whole tour/ })).toBeVisible();
  await expect(card).toBeHidden();
  await page.getByRole("button", { name: "Keep exploring" }).click();

  // Everything the tour changed in Settings is back as it was.
  const settings = await call<{ settings: { piesPerBlock: { max: number }[]; soldOut: string[] } }>(page.request, "/api/staff/settings");
  expect(settings.settings.piesPerBlock[5].max).toBe(20);
  expect(settings.settings.soldOut).toEqual([]);

  // The Tour screen knows every chapter is done.
  await page.getByRole("navigation", { name: "Staff screens" }).getByRole("link", { name: "Tour" }).click();
  await expect(page.getByText("You've finished 11 of 11 on this device.")).toBeVisible();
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

  // Leaving keeps the place: the Tour screen offers to pick it up again.
  const nav = page.getByRole("navigation", { name: "Staff screens" });
  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("link", { name: "Shorthand guide" }).click();
  await expect(page.getByRole("heading", { name: "Shorthand guide" })).toBeInViewport();
  await page.getByRole("button", { name: "Pick up where you left off (chapter 1: The order board)" }).click();
  await onStep(page, "Five-minute blocks");

  // Someone who wanders off to another screen is told where the step is, with one button to get back.
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(tourCard(page)).toContainText("This step is on the Order board screen.");
  await tourCard(page).getByRole("button", { name: "Go to Order board" }).click();
  await onStep(page, "Five-minute blocks");
  await expect(tourCard(page)).toBeInViewport({ ratio: 1 });
  // The card never sits over the row of screens.
  const navBottom = (await nav.boundingBox())!.y + (await nav.boundingBox())!.height;
  expect((await tourCard(page).boundingBox())!.y).toBeGreaterThanOrEqual(navBottom);

  // Signing out and in again partway: the welcome offers the place, and the tour card waits behind it.
  await page.getByRole("button", { name: /^Sign out/ }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const hello = page.getByRole("dialog", { name: "Welcome" });
  await expect(hello.getByRole("radio", { name: /Pick up where you left off/ })).toBeChecked();
  await expect(tourCard(page)).toHaveCount(0);
  await hello.getByRole("button", { name: "Continue" }).click();
  await onStep(page, "Five-minute blocks");
  await tourCard(page).getByRole("button", { name: "Leave the tour" }).click();

  // A chapter started on its own makes what it needs: here, the phone order nobody typed.
  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 4: In the oven, out of the oven" }).click();
  await onStep(page, "Into the oven, and out");
  const rivera = page.locator(".board .order", { hasText: "Rivera" });
  await expect(rivera).toBeVisible();

  // "Do it for me" presses the real buttons, both halves, and the tour moves on.
  const forMe = () => tourCard(page).getByRole("button", { name: "Do it for me" }).click();
  await forMe();
  await onStep(page, "Tapped the wrong one?");
  await expect(rivera.getByRole("button", { name: "P pep: out of the oven" })).toHaveAttribute("aria-pressed", "true");
  await forMe();
  await onStep(page, "Finish the order");
  await forMe();

  // A chapter taken on its own stops at its end and asks, instead of running on into the next.
  const chapterEnd = page.getByRole("dialog", { name: "The chapter is finished" });
  await expect(chapterEnd.getByRole("heading")).toHaveText("That's the end of chapter 4");
  await expect(tourCard(page)).toBeHidden();
  await chapterEnd.getByRole("button", { name: "Go on to chapter 5: Pay and hand over" }).click();
  await onStep(page, "They pay at the counter");
  await forMe();
  await onStep(page, "Hand it over");
  await expect(rivera.getByText("PAID", { exact: true })).toBeVisible();
  await forMe();
  await expect(chapterEnd.getByRole("heading")).toHaveText("That's the end of chapter 5");
  await chapterEnd.getByRole("button", { name: "Stop here" }).click();
  await expect(chapterEnd).toBeHidden();
  await expect(rivera.getByText("DONE")).toBeVisible();
  await nav.getByRole("link", { name: "Tour" }).click();
  await expect(page.getByRole("button", { name: "Pick up where you left off (chapter 6: Online orders)" })).toBeVisible();

  await call(page.request, "/api/practice", { action: "reset" });
});

test("two people can take the tour at once, each with their own customer", async ({ page, browser }) => {
  const firstChapters = async (who: Page) => {
    for (const title of ["This is the order board", "Five-minute blocks", "One order"]) await read(who, title);
    await onStep(who, "The phone rings");
    await tourCard(who).getByRole("button", { name: "Type it for me" }).click();
    await onStep(who, "Check it, then add it");
    await who.locator(".entry").getByRole("button", { name: "Add" }).click();
    await onStep(who, "It's on the board");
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
  for (const title of ["Five-minute blocks", "One order"]) await read(other, title);
  await onStep(other, "The phone rings");
  await expect(tourCard(other)).toContainText("640 Okafor");
  await tourCard(other).getByRole("button", { name: "Type it for me" }).click();
  await onStep(other, "Check it, then add it");
  await other.locator(".entry").getByRole("button", { name: "Add" }).click();
  await onStep(other, "It's on the board");

  // Each tour follows its own order, and both are on the one board.
  await expect(other.locator(".board .order", { hasText: "Okafor" })).toBeVisible();
  await expect(page.locator(".board .order", { hasText: "Okafor" })).toBeVisible();
  await read(other, "It's on the board");
  await read(other, "More shorthand");
  await onStep(other, "They call back");
  await tourCard(other).getByRole("button", { name: "Do it for me" }).click();
  await onStep(other, "Add a Coke, move the time");
  await expect(other.getByRole("dialog", { name: "Order" }).getByRole("heading").first()).toContainText("Okafor");
  await expect(page.getByRole("dialog", { name: "Order" })).toHaveCount(0);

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
  await page.getByRole("button", { name: "Start chapter 6: Online orders" }).click();
  await forMe("Hear them arrive");
  await read(page, "An online order");
  await expect(page.getByRole("button", { name: "Turn sound off" })).toBeVisible();
  await expect(page.locator(".board .order", { hasText: "Dana Whitman" })).toBeVisible();

  // The tour closes one time and opens it again, on the real board, slowly enough to see.
  await forMe("Close a pickup time");
  await halfway(page, "That time is closed online");
  await expect(page.locator(".board .online-toggle.closed")).toHaveCount(1);
  await onStep(page, "Slammed? Pause everything");
  await expect(page.locator(".board .online-toggle.closed")).toHaveCount(0);

  // Online ordering is paused and the person walks away halfway: it is switched back on.
  await page.getByRole("button", { name: "Pause online orders" }).click();
  await halfway(page, "Online ordering is paused");
  await leave();
  await expect(page.getByRole("button", { name: "Pause online orders" })).toBeVisible();
  await expect(page.locator(".board .online-toggle.closed")).toHaveCount(0);

  // The same for something marked sold out.
  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 8: Settings" }).click();
  await read(page, "Settings");
  await onStep(page, "Sold out today");
  await page.locator("#sold-out .tick", { hasText: /^Mushrooms$/ }).click();
  await halfway(page, "Mushrooms are sold out online");
  const soldOut = async () => (await call<{ settings: { soldOut: string[] } }>(page.request, "/api/staff/settings")).settings.soldOut;
  await expect.poll(soldOut).toContain("Mushrooms");
  await leave();
  await expect.poll(soldOut).not.toContain("Mushrooms");

  // The tour changes Friday's limit and saves it, then puts it back, on the real Settings screen.
  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 8: Settings" }).click();
  await read(page, "Settings");
  await forMe("Sold out today");
  await forMe("A lighter Friday");
  await onStep(page, "Put it back");
  const fridayMost = async () => (await call<{ settings: { piesPerBlock: { max: number }[] } }>(page.request, "/api/staff/settings")).settings.piesPerBlock[5].max;
  expect(await fridayMost()).toBe(15);
  await forMe("Put it back");
  await onStep(page, "The rest of Settings");
  expect(await fridayMost()).toBe(20);
  await leave();

  // The last chapter asks the person to order as a customer. The tour will place one for them instead.
  await nav.getByRole("link", { name: "Tour" }).click();
  await page.getByRole("button", { name: "Start chapter 11: Be the customer" }).click();
  await forMe("Now order one yourself", "Order one for me");
  await expect(card.getByRole("heading")).toHaveText("There it is", { timeout: 15_000 });
  await expect(card).toContainText("The tour placed this one for you");
  await expect(page.locator(".board .order", { hasText: "Jo Mercer" })).toBeInViewport();
  await card.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "The tour is finished" })).toBeVisible();

  await call(page.request, "/api/practice", { action: "reset" });
});

test("someone who skips the tour can start a busy Friday straight from the welcome", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await signInShared(page);
  const welcomeBox = page.getByRole("dialog", { name: "Welcome" });
  await expect(welcomeBox.getByRole("button", { name: "Continue" })).toBeInViewport({ ratio: 1 });
  await welcome(page, /Start a busy Friday night/);
  await expect(page.getByRole("dialog", { name: "Welcome" })).toBeHidden({ timeout: 30_000 });
  await expect(tourCard(page)).toBeHidden();
  await expect(page.locator(".bar .clock")).toHaveText(/^6:1\d PM$/);
  await expect(page.locator(".board .order").first()).toBeVisible();
  const practice = await call<{ sim: { scenario: string; autoOrders: boolean; autoKitchen: boolean } }>(page.request, "/api/practice");
  expect(practice.sim).toMatchObject({ scenario: "busy", autoOrders: true, autoKitchen: false });
  await call(page.request, "/api/practice", { action: "reset" });
});

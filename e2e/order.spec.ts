import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { FRIDAY, call, plainPie, refused, staff, startNight } from "./helpers";

/**
 * The customer's own pages, clicked through the way a customer would: build a
 * pie, check out with the practice card, see the pickup number, cancel, make
 * an account, and order from a table and the counter.
 *
 * The night spec checks the rules behind these pages; this one checks that
 * the pages themselves work, on a computer and at a phone's width.
 */

interface BoardOrder {
  id: string;
  name?: string;
  status: string;
  paid: boolean;
  total: number;
  source?: string;
  table?: string;
}

test.describe.configure({ mode: "serial" });

let boss: BrowserContext;
/** The key printed in each table's code, as a guest's phone gets it by scanning. */
let keys: Record<string, string>;

test.beforeAll(async ({ browser }) => {
  boss = await staff(browser);
  await startNight(boss.request);
  await call(boss.request, "/api/staff/settings", { dineInPhoneOrdering: true, walkInPhoneOrdering: true, dineInPayment: "reader" });
  keys = (await call<{ keys: Record<string, string> }>(boss.request, "/api/staff/tables")).keys;
});

test.afterAll(async () => {
  if (boss) await call(boss.request, "/api/staff/settings", { dineInPhoneOrdering: false, walkInPhoneOrdering: false, dineInPayment: "reader" });
  await boss?.close();
});

/** Fails the test if the page logs an error or breaks while it is used. */
function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    // A refused request (a declined card, a wrong password) is logged by the browser itself.
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text());
  });
  return errors;
}

async function boardOrder(name: string): Promise<BoardOrder | undefined> {
  const board = await call<{ orders: BoardOrder[] }>(boss.request, "/api/staff/board");
  return board.orders.find((order) => order.name === name);
}

/** The button that opens the checkout: in the side panel on a computer, at the bottom on a phone. */
const toCheckout = (page: Page) => page.getByRole("button", { name: /^(Checkout|Review order)/ }).first();

async function placed(page: Page): Promise<string> {
  await page.waitForURL(/\/order\/[A-Z0-9]+#k=/);
  return new URL(page.url()).pathname.split("/").pop() ?? "";
}

test("a customer builds a pie, pays with the test card and gets a pickup number", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/order");
  await expect(page.getByRole("heading", { name: "Order for Pickup" })).toBeVisible();

  await page.getByRole("button", { name: /The Boardwalk/ }).click();
  await expect(page.getByRole("heading", { name: "Build your pie" })).toBeVisible();
  await page.getByRole("checkbox", { name: /^Onions/ }).check();
  await page.getByLabel("How it is cooked").selectOption("Well done");
  await page.getByLabel(/Note for the kitchen/).fill("ring the bell");
  await page.getByRole("button", { name: "Add to order" }).click();

  await expect(page.getByRole("heading", { name: "Order for Pickup" })).toBeVisible();
  await page.getByRole("button", { name: "Add Mack's Caesar Salad" }).click();
  await toCheckout(page).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();

  // Pressing pay with nothing filled in says what is missing and places nothing.
  await page.getByRole("button", { name: /Place order and pay/ }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  expect(page.url()).not.toMatch(/\/order\/[A-Z0-9]+#k=/);

  await page.getByLabel("Time").selectOption("1110");
  await page.getByLabel("Name for the order").fill("Paula Pickup");
  await page.getByLabel("Phone", { exact: true }).fill("609 555 0100");
  await page.getByLabel("Email").fill("paula@example.com");
  await page.getByText("15%").click();
  await page.getByRole("button", { name: "Fill in the test card" }).click();
  await page.getByRole("button", { name: /Place order and pay/ }).click();

  const code = await placed(page);
  await expect(page.getByText("Your pickup number")).toBeVisible();
  await expect(page.getByText(/Well done/).first()).toBeVisible();
  await expect(page.getByText(/ring the bell/).first()).toBeVisible();

  // The kitchen has it, paid, and the confirmation email is written.
  const order = await boardOrder("Paula Pickup");
  expect(order?.paid).toBe(true);
  const { emails } = await call<{ emails: { to: string; subject: string; body: string }[] }>(boss.request, "/api/staff/emails");
  const email = emails.find((sent) => sent.to === "paula@example.com");
  expect(email?.subject).toMatch(/pickup number/);
  expect(email?.body).toContain(`/order/${code}`);

  // The cart is empty again for the next order.
  await page.goto("/order");
  await expect(toCheckout(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a declined card says so, keeps the order, and a good card then goes through", async ({ page }) => {
  await page.goto("/order");
  await page.getByRole("button", { name: /^Traditional Pie/ }).click();
  await page.getByRole("button", { name: "Add to order" }).click();
  await toCheckout(page).click();
  await page.getByLabel("Time").selectOption("1140");
  await page.getByLabel("Name for the order").fill("Dana Declined");
  await page.getByLabel("Phone", { exact: true }).fill("6095550111");
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByText("No tip").click();
  await page.getByRole("button", { name: /declined/ }).click();
  await page.getByRole("button", { name: /Place order and pay/ }).click();

  await expect(page.getByText("The card was declined")).toBeVisible();
  expect(await boardOrder("Dana Declined")).toBeUndefined();
  await expect(page.getByLabel("Name for the order")).toHaveValue("Dana Declined");

  await page.getByRole("button", { name: "Fill in the test card" }).click();
  await page.getByRole("button", { name: /Place order and pay/ }).click();
  await placed(page);
  await expect(page.getByText("Your pickup number")).toBeVisible();
  expect((await boardOrder("Dana Declined"))?.paid).toBe(true);
});

test("an order for tomorrow can be cancelled from its own page and is refunded", async ({ page }) => {
  await page.goto("/order");
  await page.getByRole("button", { name: /^White Pie/ }).click();
  await page.getByRole("button", { name: "Add to order" }).click();
  await toCheckout(page).click();
  await page.getByText("Tomorrow").click();
  await page.getByLabel("Time").selectOption("1080");
  await page.getByLabel("Name for the order").fill("Tom Tomorrow");
  await page.getByLabel("Phone", { exact: true }).fill("6095550122");
  await page.getByLabel("Email").fill("tom@example.com");
  await page.getByText("No tip").click();
  await page.getByRole("button", { name: "Fill in the test card" }).click();
  await page.getByRole("button", { name: /Place order and pay/ }).click();
  await placed(page);

  await page.getByRole("button", { name: "Cancel this order" }).click();
  await page.getByRole("button", { name: "Yes, cancel my order" }).click();
  await expect(page.getByRole("heading", { name: "Order canceled" })).toBeVisible();
  await expect(page.getByText(/has been refunded to your card/)).toBeVisible();

  // The link in the email still opens the page, now showing it cancelled.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Order canceled" })).toBeVisible();
});

test("a customer makes an account, orders with details filled in, and cancels from the account", async ({ page }) => {
  const errors = watch(page);
  const email = `casey${Date.now()}@example.com`;
  await page.goto("/order");
  await page.getByRole("link", { name: "Sign in" }).first().click();
  await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();
  await page.getByText("I am new").click();
  await page.getByLabel("Name").fill("Casey Mack");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Phone (optional)").fill("609-555-0142");
  await page.getByLabel("Password").fill("pizza-pie-1");
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(page.getByRole("heading", { name: "My Account" })).toBeVisible();

  await page.getByRole("link", { name: "Order for pickup" }).first().click();
  await page.getByRole("button", { name: /The White Sand/ }).click();
  await page.getByRole("button", { name: "Add to order" }).click();
  await toCheckout(page).click();
  await expect(page.getByLabel("Name for the order")).toHaveValue("Casey Mack");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByText("Tomorrow").click();
  await page.getByLabel("Time").selectOption("1080");
  await page.getByText("No tip").click();
  await page.getByRole("button", { name: "Fill in the test card" }).click();
  await page.getByRole("button", { name: /Place order and pay/ }).click();
  const code = await placed(page);

  // Signed in, the order opens without the secret part of the link.
  await page.goto(`/order/${code}`);
  await expect(page.getByText("Your pickup number")).toBeVisible();
  await page.getByRole("link", { name: "Back to my account" }).click();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();

  await page.getByRole("button", { name: /^Cancel order/ }).click();
  await page.getByRole("button", { name: "Yes, cancel my order" }).click();
  await expect(page.getByText(/Canceled, \$\d+ refunded/)).toBeVisible();

  // Signing out, the order can no longer be opened without its link.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto(`/order/${code}`);
  await expect(page.getByText("Your pickup number")).toHaveCount(0);

  // And signing back in brings the history back.
  await page.goto("/account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("pizza-pie-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "My Account" })).toBeVisible();
  await expect(page.getByText(/Canceled, \$\d+ refunded/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("a customer who forgot their password gets a link by email and chooses a new one", async ({ page }) => {
  const email = `forgetful${Date.now()}@example.com`;
  await call(page.request, "/api/account/register", { name: "Fran Forgetful", email, password: "pizza-pie-1" });
  await call(page.request, "/api/account/logout", {});

  await page.goto("/account");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Forgot Your Password?" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByText("Check your email.")).toBeVisible();

  // The practice site sends no email, so the bosses can read it, link and all, on the Emails screen.
  const { emails } = await call<{ emails: { to: string; body: string }[] }>(boss.request, "/api/staff/emails");
  const link = /https?:\/\/[^\s]+(\/account\?reset=[A-Za-z0-9_-]+)/.exec(emails.find((sent) => sent.to === email)?.body ?? "")?.[1];
  expect(link).toBeTruthy();

  await page.goto(link!);
  await expect(page.getByRole("heading", { name: "Choose a New Password" })).toBeVisible();
  await page.getByLabel("New password").fill("pizza-pie-2");
  await page.getByRole("button", { name: "Save my new password" }).click();
  await expect(page.getByRole("heading", { name: "My Account" })).toBeVisible();
  await expect(page.getByText("Hello, Fran Forgetful.")).toBeVisible();
  expect(page.url()).not.toContain("reset=");

  // The link is spent, and the new password is the one that works.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto(link!);
  await page.getByLabel("New password").fill("pizza-pie-3");
  await page.getByRole("button", { name: "Save my new password" }).click();
  await expect(page.getByText(/used or is more than an hour old/)).toBeVisible();
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("pizza-pie-2");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Hello, Fran Forgetful.")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a table orders slices and pays the server later", async ({ page }) => {
    const errors = watch(page);
    await page.goto(`/t/b2?k=${keys.b2}`);
    await expect(page.getByRole("heading", { name: "Order at Your Table" })).toBeVisible();
    await page.getByRole("button", { name: /^Slice/ }).click();
    await expect(page.getByRole("heading", { name: "Slice", exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: /^Pepperoni/ }).check();
    await page.getByRole("button", { name: /One more/ }).click();
    await page.getByRole("button", { name: "Add to order" }).click();
    await page.getByRole("button", { name: "Add Fountain Drink" }).click();
    await toCheckout(page).click();
    await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();

    // Nothing to pay now: no card, no tip, no pickup time.
    await expect(page.getByLabel("Card number")).toHaveCount(0);
    await expect(page.getByLabel("Time")).toHaveCount(0);
    await page.getByLabel("Name for the order").fill("Booth Two");
    await page.getByRole("button", { name: "Send to the kitchen" }).click();
    await placed(page);
    await expect(page.getByText("Your table", { exact: true })).toBeVisible();

    const order = await boardOrder("Booth Two");
    expect(order?.paid).toBe(false);
    await expect(page.getByText(/It should be ready around/)).toBeVisible();
    await call(boss.request, `/api/staff/orders/${order!.id}`, { action: "cancel" });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Order canceled" })).toBeVisible();
    await expect(page.getByText(/It should be ready around/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("a table pays on the phone when the restaurant has that switched on", async ({ page }) => {
    await call(boss.request, "/api/staff/settings", { dineInPayment: "phone" });
    await page.goto(`/t/o4?k=${keys.o4}`);
    await expect(page.getByRole("heading", { name: "Order at Your Table" })).toBeVisible();
    await page.getByRole("button", { name: /^Traditional Pie/ }).click();
    await page.getByRole("button", { name: "Add to order" }).click();
    await toCheckout(page).click();
    await page.getByLabel("Name for the order").fill("Outside Four");
    await page.getByText("20%").click();
    await page.getByRole("button", { name: "Fill in the test card" }).click();
    await page.getByRole("button", { name: /Place order and pay/ }).click();
    await placed(page);
    await expect(page.getByText("Your table", { exact: true })).toBeVisible();
    expect((await boardOrder("Outside Four"))?.paid).toBe(true);
  });

  test("a walk-in orders a slice at the counter", async ({ page }) => {
    await page.goto(`/counter?k=${keys.counter}`);
    await expect(page.getByRole("heading", { name: "Order at the Counter" })).toBeVisible();
    await page.getByRole("button", { name: /^Slice/ }).click();
    await page.getByRole("button", { name: "Add to order" }).click();
    await toCheckout(page).click();
    await page.getByLabel("Name for the order").fill("Walk In Wendy");
    await page.getByRole("button", { name: "Fill in the test card" }).click();
    await page.getByRole("button", { name: /Place order and pay/ }).click();
    await placed(page);
    await expect(page.getByText("Order for", { exact: true })).toBeVisible();
    expect((await boardOrder("Walk In Wendy"))?.paid).toBe(true);
  });

  test("an address typed without scanning the table's code cannot order", async ({ page, request }) => {
    await page.goto("/t/b3");
    await expect(page.getByText(/This code is out of date/)).toBeVisible();
    await page.goto(`/t/b3?k=${keys.b2}`);
    await expect(page.getByText(/This code is out of date/)).toBeVisible();

    // Nor can a script that skips the page.
    const answer = await refused(request, "/api/table/order", {
      mode: "dineIn",
      table: "b3",
      items: [plainPie],
      name: "Not Here",
      pay: "later",
      idempotencyKey: `e2e-no-key-${Date.now()}-0000000000`,
    });
    expect(answer.status).toBe(403);
    expect(await boardOrder("Not Here")).toBeUndefined();
  });

  test("making new codes stops the old ones working", async ({ browser, page }) => {
    const admin = await browser.newPage({ storageState: await boss.storageState() });
    admin.on("dialog", (dialog) => void dialog.accept());
    await admin.goto("/staff/tables");
    await expect(admin.locator(".code-card")).toHaveCount(17);
    await admin.getByRole("button", { name: "Make new codes" }).click();
    await expect
      .poll(async () => (await call<{ keys: Record<string, string> }>(boss.request, "/api/staff/tables")).keys.b2)
      .not.toBe(keys.b2);
    await admin.close();

    await page.goto(`/t/b2?k=${keys.b2}`);
    await expect(page.getByText(/This code is out of date/)).toBeVisible();
    keys = (await call<{ keys: Record<string, string> }>(boss.request, "/api/staff/tables")).keys;
    await page.goto(`/t/b2?k=${keys.b2}`);
    await expect(page.getByRole("button", { name: /^Slice/ })).toBeVisible();
  });

  test("a table that is not ours, or ordering switched off, is explained", async ({ page }) => {
    await page.goto("/t/zz9");
    await expect(page.getByText("We could not tell which table you are at.")).toBeVisible();
    await call(boss.request, "/api/staff/settings", { dineInPhoneOrdering: false });
    await page.goto(`/t/b2?k=${keys.b2}`);
    await expect(page.getByText("Ordering by phone is not switched on")).toBeVisible();
  });

  test("the pickup order page works at a phone's width", async ({ page }) => {
    await page.goto("/order");
    await page.getByRole("button", { name: /^Traditional Pie/ }).click();
    // The kind chosen on the menu is shown folded up, and can still be changed.
    await expect(page.getByRole("radio", { name: /The Wildwood/ })).toHaveCount(0);
    await page.getByRole("button", { name: /Change the kind of pie/ }).click();
    await page.locator("label").filter({ hasText: /^White/ }).click();
    await expect(page.getByRole("radio", { name: /^White/ })).toBeChecked();
    await page.getByRole("button", { name: /One more/ }).click();
    await page.getByRole("button", { name: "Add to order" }).click();
    await expect(page.getByRole("button", { name: /Review order/ })).toBeVisible();
    // The menu shows what is already in the order.
    await expect(page.getByRole("button", { name: /^White Pie/ })).toContainText("2 in your order");
    // Nothing is wider than the screen.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

async function readyToPay(page: Page, name: string) {
  await page.goto("/order");
  await page.getByRole("button", { name: /^Traditional Pie/ }).click();
  await page.getByRole("button", { name: "Add to order" }).click();
  await toCheckout(page).click();
  await fillCheckout(page, name);
}

async function fillCheckout(page: Page, name: string) {
  await page.getByLabel("Time").selectOption("1150");
  await page.getByLabel("Name for the order").fill(name);
  await page.getByLabel("Phone", { exact: true }).fill("6095550101");
  await page.getByLabel("Email").fill("guest@example.com");
  await page.getByRole("button", { name: "Fill in the test card" }).click();
}

test("two tabs sharing a cart cannot submit a second order while the first payment is pending", async ({ page, context }) => {
  await readyToPay(page, "Two Tabs");
  const other = await context.newPage();
  await other.goto("/order?view=checkout");
  await fillCheckout(other, "Two Tabs");
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/order", async (route) => {
    await pending;
    await route.continue();
  });
  let requests = 0;
  context.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/order")) requests++;
  });
  try {
    const submitted = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/api/order"));
    await page.getByRole("button", { name: /Place order and pay/ }).click();
    await submitted;
    await other.getByRole("button", { name: /Place order and pay/ }).click();
    await expect(other.getByText(/being placed in another tab/)).toBeVisible();
    expect(requests).toBe(1);
  } finally {
    release();
  }
  await placed(page);
  await expect(other.getByText("Your order is empty.")).toBeVisible();
  expect((await boardOrder("Two Tabs"))?.paid).toBe(true);
});

test("a closed window cannot silently move the customer into another block", async ({ page }) => {
  await readyToPay(page, "Window Test");
  await expect(page.getByText("Pickup · 7:10–7:14 PM")).toBeVisible();
  const closed = (value: boolean) => call(boss.request, "/api/staff/blocks", { date: FRIDAY, block: 1150, closed: value });
  await closed(true);
  try {
    const response = page.waitForResponse((res) => res.url().endsWith("/api/order") && res.request().method() === "POST");
    await page.getByRole("button", { name: /Place order and pay/ }).click();
    expect((await response).status()).toBe(409);
    await expect(page.getByLabel("Time")).toHaveValue("");
    await expect(page.getByLabel("Name for the order")).toHaveValue("Window Test");
    expect(await boardOrder("Window Test")).toBeUndefined();
  } finally {
    await closed(false);
  }
});

test("a lost checkout response survives a reload without another payment", async ({ page }) => {
  let charges = 0;
  await readyToPay(page, "Receipt Recovery");
  await page.route("**/api/order", async (route) => {
    charges++;
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort("failed");
  });
  await page.getByRole("button", { name: /Place order and pay/ }).click();
  await expect(page.getByRole("button", { name: "Check order status" })).toBeVisible();
  await page.reload();
  await placed(page);
  await expect(page.getByText("Your pickup number")).toBeVisible();
  expect(charges).toBe(1);
  expect((await boardOrder("Receipt Recovery"))?.paid).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("macks-checkout-pickup"))).toBeNull();
});

test("an invented confirmation link cannot report an order as placed", async ({ page }) => {
  await page.goto("/order/FAKE999?placed=1");
  await expect(page.getByRole("heading", { name: "Check your order" })).toBeVisible();
  await expect(page.getByText(/your order is in/i)).toHaveCount(0);
});

test.describe("small phone checkout", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test("customize two pies, change quantity, take the first window and read the receipt", async ({ page }) => {
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.goto("/order");
    await expect(page.getByText(/Estimated pickup.*about \d+ min/).first()).toBeVisible();
    await fits();
    await page.getByRole("button", { name: /^Half and Half/ }).tap();
    await page.getByLabel("First half", { exact: true }).selectOption("boardwalk");
    await page.getByRole("checkbox", { name: /^Sausage/ }).check();
    await page.getByText("2nd half", { exact: true }).tap();
    await page.getByRole("button", { name: /One more/ }).tap();
    await fits();
    await page.getByRole("button", { name: /Add to order/ }).tap();
    await expect(page.getByRole("button", { name: /Review order/ })).toHaveText(/2/);
    await toCheckout(page).tap();
    await page.getByRole("button", { name: /One fewer/ }).tap();
    await page.getByRole("button", { name: /First available/ }).tap();
    await page.getByLabel("Name for the order").fill("Small Phone");
    await page.getByLabel("Phone", { exact: true }).fill("6095550100");
    await page.getByLabel("Email").fill("phone@example.com");
    await page.getByRole("button", { name: "Fill in the test card" }).tap();
    await fits();
    await page.getByRole("button", { name: /Place order and pay/ }).tap();
    await placed(page);
    await expect(page.getByText("Your pickup number")).toBeInViewport();
    await expect(page.getByText(/Ready at/)).toBeVisible();
    await fits();
  });
});

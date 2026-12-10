// Makes the try-it-out guide for the family: a PDF with pictures of the real
// screens and plain directions for trying the practice site.
//
//   node scripts/make-guide.mjs [out.pdf]
//
// It takes the pictures from a site running on this machine (GUIDE_BASE,
// http://localhost:3211 by default) with the local practice logins, and
// starts a pretend busy Friday there, replacing whatever orders that
// database holds. It refuses any address that is not this machine. The
// payment picture alone comes from the practice site (GUIDE_PRACTICE), which
// shows Square's own card form; nothing is ordered there.
//
// Run it again whenever the look or the wording of the screens changes.

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, devices } from "@playwright/test";

const BASE = process.env.GUIDE_BASE ?? "http://localhost:3211";
const PRACTICE = process.env.GUIDE_PRACTICE ?? "https://macks-pizza.vercel.app";
const out = resolve(process.argv[2] ?? "try-it-guide.pdf");
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error("The pictures are taken from a site on this machine only. GUIDE_BASE must be http://localhost:<port>.");
  process.exit(1);
}

const shots = mkdtempSync(join(tmpdir(), "macks-guide-"));
const picture = (name) => join(shots, `${name}.jpg`);
const site = PRACTICE.replace(/^https?:\/\//, "");

const browser = await chromium.launch();

// ---------- Set the scene: a busy pretend Friday, paused at 6:30.
const staff = await browser.newContext({ baseURL: BASE, viewport: { width: 1180, height: 800 }, deviceScaleFactor: 1.5 });
const signIn = await staff.request.post("/api/staff/login", { data: { username: "david", password: "macks-dev-1" } });
if (!signIn.ok()) throw new Error(`Could not sign in to ${BASE} (${signIn.status()}). Is the site running with the local practice logins?`);
const practice = (data) => staff.request.post("/api/practice", { data });
await practice({ action: "reset" });
await practice({ action: "start", scenario: "busy", date: "2027-07-09", minutes: 1110, speed: 1, autoOrders: true, autoKitchen: true });
await practice({ action: "clock", running: false });

const snap = (page, name, options = {}) => page.screenshot({ path: picture(name), type: "jpeg", quality: 82, ...options });

/**
 * Puts numbered dots beside things on the page, so the guide can point at
 * them. Each target is [number, CSS selector, where, lowest top edge, exact
 * text]; the first match that is on screen is used.
 */
async function mark(page, targets) {
  await page.evaluate((list) => {
    for (const [number, selector, where, minTop = 0, text] of list) {
      const found = [...document.querySelectorAll(selector)].find((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.top > minTop && box.bottom < window.innerHeight - 4 && (!text || el.textContent.trim() === text);
      });
      if (!found) continue;
      const box = found.getBoundingClientRect();
      const x = where === "right" ? box.right + 20 : where === "corner" ? box.left + 6 : box.left - 20;
      const y = where === "corner" ? box.top - 2 : box.top + box.height / 2;
      const dot = document.createElement("div");
      dot.textContent = String(number);
      dot.style.cssText = `position:fixed;z-index:99999;left:${x - 15}px;top:${y - 15}px;width:30px;height:30px;border-radius:50%;background:#f5b301;color:#111;font:bold 17px/30px Arial,sans-serif;text-align:center;box-shadow:0 0 0 3px #fff,0 2px 6px rgba(0,0,0,.5)`;
      document.body.append(dot);
    }
  }, targets);
}

// ---------- The staff screens.
const page = await staff.newPage();
await page.goto("/staff/practice");
await page.getByRole("heading", { name: "The practice night now" }).waitFor();
await snap(page, "practice", { clip: { x: 0, y: 0, width: 1180, height: 610 } });

await page.setViewportSize({ width: 1180, height: 600 });
await page.goto("/staff");
await page.locator(".block-head").first().waitFor();
await page.waitForTimeout(1200);
await mark(page, [
  [1, ".daybar > button, .daybar button", "corner"],
  [2, ".stats", "right"],
  [3, ".block-head", "left", 130],
  [4, "button.stamp.in", "left", 180],
  [5, ".more", "right", 180, "Edit order"],
  [6, ".entry input, .entry textarea", "corner"],
  [7, "button", "corner", 0, "Pause online orders"],
  [8, "select", "left"],
]);
await snap(page, "board");

await page.reload();
await page.locator(".block-head").first().waitFor();
await page.getByRole("button", { name: "Side by side" }).click();
await page.waitForTimeout(800);
await snap(page, "board-side");
await page.setViewportSize({ width: 1180, height: 800 });

await page.goto("/staff/settings");
await page.locator("#pies").waitFor();
await page.waitForTimeout(600);
await snap(page, "settings-top", { clip: { x: 0, y: 0, width: 1180, height: 150 } });
await page.locator("#pies").screenshot({ path: picture("settings-pies"), type: "jpeg", quality: 82 });

await staff.close();

// ---------- Ordering as a customer, on a phone.
const phone = await browser.newContext({ ...devices["iPhone 13"], baseURL: BASE });
const p = await phone.newPage();
const pause = () => p.waitForTimeout(450);
/** Scrolls so that this heading sits just under the top of the screen. */
const toTop = (heading) => heading.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 24));
const top = { clip: { x: 0, y: 0, width: 390, height: 500 } };
const bottom = { clip: { x: 0, y: 664 - 500, width: 390, height: 500 } };
await p.goto("/");
await pause();
await snap(p, "c1-home", top);
await p.goto("/order");
await p.getByRole("heading", { name: "Order for Pickup" }).waitFor();
await p.getByText("Pizza", { exact: true }).first().scrollIntoViewIfNeeded();
await p.evaluate(() => window.scrollBy(0, -40));
await pause();
await snap(p, "c2-menu", top);
await p.getByRole("button", { name: /The Boardwalk/ }).click();
await p.getByRole("heading", { name: "Build your pie" }).waitFor();
await p.getByRole("checkbox", { name: /^Onions/ }).check();
await p.getByText("1st half").click();
await p.getByText("Extra toppings").scrollIntoViewIfNeeded();
await pause();
await snap(p, "c3-builder", bottom);
await p.getByRole("button", { name: "Add to order" }).click();
await p.getByRole("button", { name: /^(Checkout|Review order)/ }).first().click();
await p.getByRole("heading", { name: "Checkout" }).waitFor();
await p.getByLabel("Time").selectOption({ label: "7:15 PM" });
await toTop(p.getByRole("heading", { name: "Pickup time" }));
await pause();
await snap(p, "c4-time", top);
await p.getByLabel("Name for the order").fill("Jodi Adamchak");
await p.getByLabel("Phone", { exact: true }).fill("609 555 0100");
await p.getByLabel("Email").fill("jodi@example.com");
await p.getByText("15%").click();
await p.getByRole("button", { name: "Fill in the test card" }).click();
await p.getByRole("button", { name: /Place order and pay/ }).click();
await p.waitForURL(/\/order\/[A-Z0-9]+\?k=/);
await p.getByText("Your pickup number").waitFor();
await p.getByRole("heading", { name: /Thank you/ }).scrollIntoViewIfNeeded();
await pause();
await snap(p, "c6-confirmation", top);
await phone.close();

// The payment step as the practice site shows it, with Square's card form. Nothing is ordered.
let squareForm = true;
try {
  const live = await browser.newContext({ ...devices["iPhone 13"], baseURL: PRACTICE });
  const l = await live.newPage();
  await l.goto("/order");
  await l.getByRole("button", { name: /^Traditional Pie/ }).click({ timeout: 20_000 });
  await l.getByRole("button", { name: "Add to order" }).click();
  await l.getByRole("button", { name: /^(Checkout|Review order)/ }).first().click();
  const card = l.frameLocator('iframe[title="Secure Credit Card Form"]');
  await card.locator("#cardNumber").fill("4111 1111 1111 1111", { timeout: 25_000 });
  await card.locator("#expirationDate").fill("12/30");
  await card.locator("#cvv").fill("111");
  await card.locator("#postalCode").fill("08247");
  await toTop(l.getByRole("heading", { name: "Payment" }));
  await l.waitForTimeout(600);
  await snap(l, "c5-payment", top);
  await live.close();
} catch (error) {
  squareForm = false;
  console.error(`No payment picture from ${PRACTICE}: ${String(error).split("\n")[0]}`);
}

// ---------- The guide itself.
const img = (name, alt, cls = "") =>
  `<img class="${cls}" alt="${alt}" src="data:image/jpeg;base64,${readFileSync(picture(name)).toString("base64")}">`;
const phoneShot = (name, caption) => `<figure class="phone">${img(name, caption)}<figcaption>${caption}</figcaption></figure>`;
const dot = (number) => `<span class="dot">${number}</span>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Trying the new Mack's website and ordering</title>
<style>
  @page { size: Letter; margin: 0.6in 0.65in; }
  * { box-sizing: border-box; }
  body { font: 12.5pt/1.5 Arial, "Liberation Sans", Helvetica, sans-serif; color: #1c1c1c; margin: 0; }
  h1 { font-size: 27pt; line-height: 1.15; margin: 0 0 6pt; color: #17364b; }
  h2 { font-size: 19pt; margin: 0 0 8pt; color: #17364b; border-bottom: 2.5pt solid #f5b301; padding-bottom: 4pt; }
  h3 { font-size: 13.5pt; margin: 14pt 0 4pt; color: #17364b; }
  p { margin: 0 0 8pt; }
  section { break-before: page; }
  section.first { break-before: auto; }
  .lead { font-size: 14.5pt; }
  .small { font-size: 10.5pt; color: #555; }
  ol, ul { margin: 0 0 8pt; padding-left: 22pt; }
  li { margin-bottom: 5pt; }
  .box { border: 1.5pt solid #17364b; border-radius: 6pt; padding: 10pt 14pt; margin: 10pt 0; break-inside: avoid; }
  .box.safe { background: #fff7dc; border-color: #f5b301; }
  .links { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; }
  .links .box { margin: 0; }
  .where { font: bold 12pt/1.3 "Courier New", "Liberation Mono", monospace; color: #17364b; white-space: nowrap; }
  .label { font-size: 10pt; font-weight: bold; text-transform: uppercase; letter-spacing: .06em; color: #555; }
  b.key { background: #e8eef2; border: 1pt solid #9db0bd; border-radius: 3pt; padding: 0 4pt; white-space: nowrap; font-weight: bold; }
  img { max-width: 100%; display: block; border: 1pt solid #888; border-radius: 4pt; }
  img.wide { width: 100%; margin: 8pt 0; }
  img.wide.pies { width: 74%; }
  .phones { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12pt; margin: 8pt 0; }
  figure { margin: 0; break-inside: avoid; }
  figcaption { font-size: 10.5pt; line-height: 1.35; margin-top: 4pt; }
  .dot { text-indent: 0; display: inline-block; width: 17pt; height: 17pt; border-radius: 50%; background: #f5b301; color: #111; font: bold 10.5pt/17pt Arial, sans-serif; text-align: center; margin-right: 3pt; }
  .keyed { list-style: none; padding-left: 0; }
  .keyed li { padding-left: 26pt; text-indent: -26pt; break-inside: avoid; font-size: 11pt; line-height: 1.4; margin-bottom: 3pt; }
  table { border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 11pt; line-height: 1.4; }
  th, td { border: 1pt solid #b9c4cc; padding: 4pt 8pt; text-align: left; vertical-align: top; }
  th { background: #e8eef2; }
  .check li { list-style: "\\2610  "; padding-left: 4pt; }
</style></head><body>

<section class="first">
  <p class="label">Mack's Pizza of Stone Harbor &middot; practice site &middot; December 2026</p>
  <h1>Trying the new website, online ordering and order board</h1>
  <p class="lead">A guide for Jodi and Bob. It takes about twenty minutes, on a phone, a tablet or a computer.</p>

  <div class="box safe">
    <b>Nothing here is real, and you cannot break anything.</b> This is a practice copy. No real money moves, no customer can see it, and the real Square account is not touched. Every order is made up. If it ever gets messy, one button wipes it clean (page 2).
  </div>

  <h3>The two places to go</h3>
  <div class="links">
    <div class="box"><p class="label">What customers see</p><p class="where">${site}</p><p class="small">The website and online ordering. No sign-in needed.</p></div>
    <div class="box"><p class="label">What staff see</p><p class="where">${site}/staff</p><p class="small">The order board, settings and reports. Needs your sign-in.</p></div>
  </div>

  <h3>Signing in to the staff side</h3>
  <ol>
    <li>Go to <b>${site}/staff</b>.</li>
    <li>Type your sign-in name (<b>jodi</b> or <b>bob</b>) and the starting passcode David gives you.</li>
    <li>The first time, it asks you to choose your own password. After that, use that password.</li>
  </ol>
  <p>A yellow strip saying <b>Practice site</b> or a yellow <b>PRACTICE</b> label is always on screen, so you know where you are.</p>

  <h3>The quickest way to see everything</h3>
  <table>
    <tr><th style="width:26pt">1</th><td><b>Start a pretend Friday night</b>, so the board is full of orders.</td><td style="width:64pt">Page 2</td></tr>
    <tr><th>2</th><td><b>Order a pie as a customer</b> on your phone and pay with the test card.</td><td>Page 3</td></tr>
    <tr><th>3</th><td><b>Watch it arrive on the order board</b>, and stamp pies in and out.</td><td>Page 5</td></tr>
    <tr><th>4</th><td><b>Change a setting</b>, such as how many pies fit in a five-minute block.</td><td>Page 7</td></tr>
  </table>
</section>

<section>
  <h2>1. Start a pretend night</h2>
  <p>The practice site can pretend it is any day and time. Start a busy Friday in July and the whole system behaves as if it were: the board fills with made-up orders, more keep arriving, and the pies get stamped by themselves.</p>
  <ol>
    <li>Sign in to the staff side and tap <b class="key">Practice night</b> in the row of links across the top.</li>
    <li>Tap <b class="key">Friday 6:15 PM, busy</b>, then <b class="key">Start the practice night</b>.</li>
    <li>Tap <b class="key">Order board</b> to watch it.</li>
  </ol>
  ${img("practice", "The practice night screen", "wide")}
  <h3>Handy buttons on this screen</h3>
  <ul>
    <li><b class="key">Speed</b> makes the night run faster, up to 60 times, so an evening passes in minutes.</li>
    <li><b class="key">Jump ahead 15 minutes</b> and <b class="key">Jump ahead 1 hour</b> skip forward.</li>
    <li>Untick <b>The kitchen stamps pies by itself</b> to practise stamping pies yourself.</li>
    <li><b class="key">Go back to the real time</b> ends the pretend night.</li>
    <li><b class="key">Wipe all practice orders</b>, at the bottom under &ldquo;Start clean&rdquo;, removes every practice order and starts fresh. Settings and logins stay.</li>
  </ul>
  <p class="small">While a pretend night is running, the customer website believes it is that day and time too, so the pickup times it offers match the board.</p>
</section>

<section>
  <h2>2. Order a pie as a customer</h2>
  <p>Do this on your phone, the way most customers will. Go to <b>${site}</b>.</p>
  <div class="phones">
    ${phoneShot("c1-home", "<b>1.</b> On the website, tap <b>Order Online</b>.")}
    ${phoneShot("c2-menu", "<b>2.</b> Tap <b>Choose</b> on any pie. Salads and drinks have an <b>Add</b> button further down.")}
    ${phoneShot("c3-builder", "<b>3.</b> Pick a size and tick any extra toppings. Each topping can go on the whole pie or one half. The price at the bottom keeps up. Tap <b>Add to order</b>.")}
  </div>
  <div class="phones">
    ${phoneShot("c4-time", "<b>4.</b> Tap <b>Review order</b>, then choose a pickup day and time. Times are five minutes apart, up to a week ahead.")}
    ${squareForm ? phoneShot("c5-payment", "<b>5.</b> Fill in a name, phone and email, choose a tip or none, then pay with the test card (next page).") : ""}
    ${phoneShot("c6-confirmation", "<b>6.</b> The customer gets a pickup number to the minute. They give that number at the counter.")}
  </div>
</section>

<section>
  <div class="box">
    <p><b>The test card</b> (pretend money only):</p>
    <table>
      <tr><th>Card number</th><td>4111 1111 1111 1111</td><th>Expiry</th><td>12/30</td></tr>
      <tr><th>CVV</th><td>111</td><th>ZIP</th><td>08247</td></tr>
    </table>
    <p class="small" style="margin:0">To see what a customer sees when their card is declined, use CVV 911 instead.</p>
  </div>
  <h3>More things to try as a customer</h3>
  <ul>
    <li><b>Half and Half:</b> two different pies on one, such as half Boardwalk, half White.</li>
    <li><b>A gluten free pie:</b> check that the notice about wheat flour reads the way you want.</li>
    <li><b>Cancel the order:</b> the confirmation page has <b class="key">Cancel this order</b>. It refunds the card by itself, up to two hours before pickup. After that the customer is told to call.</li>
    <li><b>More than 10 pies:</b> the site stops at 10 and asks the customer to call.</li>
    <li><b>An account:</b> tap <b>Sign in</b>, then &ldquo;I am new&rdquo;. An account remembers the customer's details and past orders. Ordering without one works just the same.</li>
    <li><b>A full time:</b> when a five-minute block has its maximum pies, customers are simply not offered it.</li>
  </ul>
  <h3>Where the emails go</h3>
  <p>A real customer gets a confirmation email. The practice site sends no real email. To read what would have been sent, sign in to the staff side and tap <b class="key">Emails</b>.</p>
  <h3>The rest of the website</h3>
  <p>Have a look at the home page, <b>Our Menu</b>, <b>Home Bake Pies</b> and <b>Gallery</b>, and at <b>Ordering terms</b> and <b>Privacy</b> at the very bottom of every page. The look of the site (colours, lettering, photos) is not final, so say what you like and what you do not.</p>
</section>

<section>
  <h2>3. The order board</h2>
  <p>This replaces the shared Google Doc. It reads the same way, in five-minute blocks with a line of shorthand for each pie, but online orders arrive by themselves and every device shows the same thing.</p>
  ${img("board", "The order board with numbered points", "wide")}
  <ul class="keyed">
    <li>${dot(1)}<b>The day.</b> The arrows move back or forward a day, so you can see tomorrow's pre-orders or look back at last night. <b class="key">Jump to now</b> brings you back to the current time.</li>
    <li>${dot(2)}<b>The count.</b> Pies waiting, pies in the oven, and pies out so far today.</li>
    <li>${dot(3)}<b>A five-minute block.</b> Its time, then how many pies it holds against the most it may take: &ldquo;20/20 pies&rdquo; is full. The <b>Online</b> tag shows that online customers can choose this time. Tap it to take that time away from them; tap again to give it back.</li>
    <li>${dot(4)}<b>IN and OUT.</b> Tap <b>IN</b> when a pie goes in the oven and <b>OUT</b> when it is done. Tap again to take a stamp back. Finished orders turn pale.</li>
    <li>${dot(5)}<b>Edit order.</b> Opens the order: correct it, mark it paid, or cancel it. The line beside it shows the pickup number, the name or table, <b>OL</b> for an online order, and <b>PAID</b> or the amount still owed.</li>
    <li>${dot(6)}<b>Type a phone order.</b> Use the same shorthand as today, then the time and name, and tap <b class="key">Add</b>. For example <b>P 1/2 pep / P ws 650 Kelly</b> is two pies for Kelly at 6:50, and <b>Mp tc wd c3</b> is a well done Tram Car My Pie for table C3. It shows what it understood, with the price, before you add it.</li>
    <li>${dot(7)}<b>Pause online orders.</b> Stops online customers choosing any time for the rest of that day. Tap again to turn them back on. Beside it: <b class="key">Hide finished</b> clears done orders out of view, <b class="key">Side by side</b> changes the layout, and <b class="key">Sound</b> rings when an online order arrives.</li>
    <li>${dot(8)}<b>Who you are.</b> On the practice site you can switch between Admin, Manager and Employee here, to see exactly what each one can and cannot do.</li>
  </ul>
</section>

<section>
  <h3 style="margin-top:0">Side by side</h3>
  <p>The board runs down the page to begin with, like the Google Doc. <b class="key">Side by side</b> lays the five-minute blocks out as columns, which suits a wide screen on the wall. Each device remembers its own choice.</p>
  ${img("board-side", "The order board side by side", "wide")}
  <h3>Things to try on the board</h3>
  <ul>
    <li>Place an online order on your phone (page 3) and watch it appear, marked <b>OL</b> and <b>PAID</b>.</li>
    <li>On the Practice night screen, untick &ldquo;The kitchen stamps pies by itself&rdquo;, then stamp a few pies IN and OUT yourself.</li>
    <li>Type a phone order at the bottom in your usual shorthand. Try a hard one. Anything it does not recognise is kept as a note, and a price it is unsure of is flagged &ldquo;check price&rdquo;.</li>
    <li>Type two phone orders for the same minute, such as <b>P 650 Kelly</b> and <b>P 650 Jones</b>. Both are tagged <b>SHARED, ASK NAME</b>, so whoever is at the counter asks for the name as well as the number.</li>
    <li>Tap the right arrow by the date to see tomorrow, then <b class="key">Jump to now</b>.</li>
    <li>Open the board on two devices at once and stamp a pie on one. It shows on the other within a few seconds.</li>
  </ul>
</section>

<section>
  <h2>4. Settings: what a manager can change</h2>
  <p>Tap <b class="key">Settings</b> on the staff side. Each part has its own <b>Save</b> button, and a change takes effect straight away.</p>
  ${img("settings-top", "The settings links", "wide")}
  <h3>Pies per block</h3>
  <p>Two numbers for each day of the week.</p>
  <ul>
    <li><b>Most pies:</b> the most the kitchen takes in a five-minute block. To begin with: Monday to Thursday 10, Friday and Saturday 20, Sunday 15.</li>
    <li><b>Share numbers until:</b> a block has only five pickup numbers, one for each minute (5:15 to 5:19). If five small orders take all five, later online orders share a number, so the block can still fill up, until it holds this many pies. To begin with: Monday to Thursday 8, Friday and Saturday 15, Sunday 11. Two customers with the same number are told apart by name, and the board tags both orders.</li>
  </ul>
  ${img("settings-pies", "Pies per block for each day", "wide pies")}
  <p><b>Try it:</b> change Friday's <b>Most pies</b> from 20 to 15 and press <b class="key">Save</b>. Go back to the order board: Friday&rsquo;s blocks now fill up at 15 pies instead of 20, and online customers are offered fewer times. Put it back to 20 when you are done.</p>
</section>

<section>
  <h3 style="margin-top:0">The other settings</h3>
  <table>
    <tr><th style="width:120pt">Sold out today</th><td>Tick anything that has run out. Customers can no longer choose it.</td></tr>
    <tr><th>Lead times</th><td>How soon an online order can be picked up (10 minutes to begin with), and how soon a table's order goes on the board.</td></tr>
    <tr><th>Opening hours</th><td>The usual hours for each day. Pickup times follow them. Once the real system is connected, these stay in step with Square.</td></tr>
    <tr><th>Special days</th><td>One-off closures or different hours: a holiday, a private party.</td></tr>
    <tr><th>Season</th><td>Close for the winter. The website shows your message and the reopening date, and nobody can order.</td></tr>
    <tr><th>Ordering switches</th><td>Turn online ordering on or off. Turn ordering by phone at tables and at the counter on or off, and choose whether tables pay on their phone or pay staff.</td></tr>
    <tr><th>Online order rules</th><td>How many days ahead customers can order (7), the most pies in one online order (10), how late they can cancel (2 hours before pickup), and the tip choices (10%, 15%, 20%).</td></tr>
  </table>
  <h3>The other staff screens</h3>
  <table>
    <tr><th style="width:120pt">Orders</th><td>Every order for a day, with totals. Search any day by name, phone, email or order code. An admin can refund from here.</td></tr>
    <tr><th>Emails</th><td>The emails sent to customers.</td></tr>
    <tr><th>Reports</th><td>Sales by day, pies by hour, and what sells most.</td></tr>
    <tr><th>Table codes</th><td>A code to print for each table and the counter, for guests to order from their own phone. This is built but switched off to begin with.</td></tr>
    <tr><th>Logins</th><td>Add or remove staff sign-ins and choose what each may do.</td></tr>
  </table>
  <h3>Who can do what</h3>
  <table>
    <tr><th style="width:120pt">Employee</th><td>See the board, stamp pies, enter, change and cancel orders, take pickup times away from online customers, mark things sold out.</td></tr>
    <tr><th>Manager</th><td>All of that, plus hours, pies per block and lead times.</td></tr>
    <tr><th>Admin</th><td>All of that, plus refunds, logins, the ordering switches, the season and reports.</td></tr>
  </table>
</section>

<section>
  <h2>5. What we would like to hear from you</h2>
  <p>Notes of any kind help: a text, a phone call, or a picture of the screen with a scribble on it. Send them to David.</p>
  <ul class="check">
    <li>Does the order board read the way the Google Doc does? Is anything the kitchen relies on missing?</li>
    <li>Are the pies per block right for each day: Monday to Thursday 10, Friday and Saturday 20, Sunday 15?</li>
    <li>Pickup numbers are shared until a block holds 15 pies on Friday and Saturday, 11 on Sunday and 8 Monday to Thursday. Are those right?</li>
    <li>Is a 10 minute lead time right for pickup, and for tables?</li>
    <li>Are the online rules right: order up to 7 days ahead, at most 10 pies, cancel up to 2 hours before pickup?</li>
    <li>Are the tip choices right (10%, 15%, 20%, or the customer's own amount, nothing chosen for them)?</li>
    <li>Is any wording wrong or confusing for a customer? Is anything on the menu or a price wrong?</li>
    <li>Should guests be able to order from their phone at a table when we open, or should that stay off?</li>
    <li>Jodi: the Ordering terms and Privacy pages are a full draft written for your review.</li>
    <li>The look of the website: what do you like, and what would you change?</li>
  </ul>
  <h3>What happens after you say go</h3>
  <p>Nothing real is switched on until you both agree. When you do, the remaining steps are: a separate database for real orders, connecting the real Square account, moving the restaurant's web address over from the old site, and setting up the confirmation emails. David will take you through each one first.</p>
</section>
</body></html>`;

const sheet = await browser.newPage();
await sheet.setContent(html, { waitUntil: "load" });
await sheet.pdf({ path: out, format: "Letter", printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>",
  footerTemplate: `<div style="width:100%;font:8pt Arial,sans-serif;color:#666;text-align:center">Mack's Pizza practice site guide &middot; page <span class="pageNumber"></span> of <span class="totalPages"></span></div>`,
  margin: { top: "0.6in", bottom: "0.7in", left: "0.65in", right: "0.65in" } });
writeFileSync(join(shots, "guide.html"), html);
await browser.close();
console.log(`Wrote ${out}. Pictures and the page it was made from are in ${shots}.`);

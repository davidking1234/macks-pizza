/**
 * What the tour teaches, step by step.
 *
 * Each step happens on one of the real staff screens. It can point at
 * something (`target`), and it can tell when the person has done what was
 * asked (`done`) so the tour moves on by itself. A step with no `done` just
 * explains and waits for Next.
 *
 * The tour follows one made-up order, for a customer called Rivera, from the
 * phone call to the hand-over, so the names below matter: nobody else on a
 * practice night is called Rivera or Dana Whitman.
 */

import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { forgetSeen } from "../seen";
import { choose, count, nudgeBoard, press, shown, shownAll, typeInto, withText } from "./dom";

/**
 * Something a step changes on the practice site that a later step puts back.
 * The tour remembers what is still changed, and puts it back itself when the
 * person skips that later step or leaves the tour in between.
 */
export type Left = "times" | "mushrooms" | "friday" | "employee";
export const everyLeft: Left[] = ["times", "mushrooms", "friday", "employee"];

export interface Step {
  /** The staff screen this happens on. The tour sends the person there first. */
  path: string;
  title: string;
  body: ReactNode;
  /** What to point at. Without it the card sits in the middle of the screen. */
  target?: () => HTMLElement | null;
  /** Called once when the step is on show. What it returns is handed to `done`. */
  note?: () => unknown;
  /** True once the person has done the thing. */
  done?: (noted: unknown) => boolean;
  /** What "Do it for me" does. Without it, the thing pointed at is tapped. */
  auto?: () => void | Promise<void>;
  autoLabel?: string;
  /** Gets the practice night ready for this step, when an earlier one was skipped. */
  setup?: () => Promise<void>;
  /** Brings back what the step points at, when the person closed it. */
  reveal?: () => void;
  /** The step is about an order's panel. Before any other step the tour closes a panel left open. */
  panel?: boolean;
  /** Doing this step changes this on the practice site. */
  leaves?: Left;
  /** Doing this step puts it back. */
  restores?: Left;
}

export interface Chapter {
  id: string;
  title: string;
  /** One line for the list of chapters. */
  about: string;
  steps: Step[];
}

/** The pretend Friday the tour runs on, at 6:15 in the evening. */
export const TOUR_DATE = "2027-07-09";
export const TOUR_MINUTES = 18 * 60 + 15;

/** The name on each staff screen's link, for "tap Settings in the top row". */
export const screenNames: Record<string, string> = {
  "/staff": "Order board",
  "/staff/orders": "Orders",
  "/staff/settings": "Settings",
  "/staff/emails": "Emails",
  "/staff/reports": "Reports",
  "/staff/tables": "Table codes",
  "/staff/logins": "Logins",
  "/staff/practice": "Practice night",
  "/staff/account": "My password",
};

const PHONE_ORDER = "P pep / P 1/2 mush 640 Rivera";

const Key = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;

// The board

const board = "/staff";
const nowHead = () => shown(".board .block.is-now .block-head") ?? shown(".board .block.after-now .block-head");
const anOrder = () => shown(".board .block.is-now .order:not(.done), .board .block.after-now .order:not(.done)") ?? shown(".board .order");
const dayButton = (name: string) => withText<HTMLButtonElement>(".daybar button", name);
const entryBox = () => shown<HTMLInputElement>(".entry input");

function card(name: string): HTMLElement | null {
  return withText(".board .order .who", name)?.closest<HTMLElement>(".order") ?? null;
}
const rivera = () => card("Rivera");
const dana = () => card("Dana Whitman");
const riveraStamps = (selector: string) => {
  const order = rivera();
  return order ? shownAll(selector, order) : [];
};

interface BoardLook {
  date: string;
  orders: { name?: string; status: string }[];
}

/** True when the day has this customer's order and it has not been cancelled. */
async function onTheDay(name: string): Promise<{ date: string; there: boolean }> {
  const day = await api<BoardLook>("/api/staff/board");
  return { date: day.date, there: day.orders.some((order) => order.name === name && order.status !== "cancelled") };
}

/** A finished order the board is hiding cannot be pointed at: show finished orders again. */
function showFinished(): void {
  const hide = dayButton("Hide finished");
  if (hide?.getAttribute("aria-pressed") === "true") press(hide);
}

/** Puts Rivera's phone order on the board if it is not there (a skipped step, or someone wiped the night). */
async function needRivera(): Promise<void> {
  // The order is followed until it is finished, so finished orders must stay on show.
  showFinished();
  if (rivera()) return;
  const day = await onTheDay("Rivera");
  if (!day.there) await api("/api/staff/orders", { text: PHONE_ORDER, date: day.date });
  nudgeBoard();
}

/** Makes sure the pretend online order has arrived. */
async function needDana(): Promise<void> {
  showFinished();
  if (dana()) return;
  if (!(await onTheDay("Dana Whitman")).there) await api("/api/practice", { action: "onlineOrder" });
  nudgeBoard();
}

// The panel that opens for one order

const drawer = () => shown(".drawer");
const drawerButton = (name: string) => withText<HTMLButtonElement>(".drawer .btn", name);
/** True when the panel that is open is Rivera's, not some other order's. */
const riveraOpen = () => (shown(".drawer h2")?.textContent ?? "").includes("Rivera");
const riveraButton = (name: string) => (riveraOpen() ? drawerButton(name) : null);
const riveraText = () => (riveraOpen() ? shown<HTMLTextAreaElement>(".drawer textarea") : null);
const openRivera = () => {
  if (riveraOpen()) return;
  // Some other order's panel is in the way: close it, then open the right one.
  const other = drawer() !== null;
  if (other) press(drawerButton("Close"));
  window.setTimeout(() => press(shown(".meta", rivera() ?? undefined)), other ? 200 : 0);
};

// Settings

const fridayMost = () => shown<HTMLInputElement>('#pies input[aria-label="Friday most pies"]');
const piesSaved = () => shown("#pies .saverow .ok") !== null;
const mushrooms = () => withText("#sold-out .tick", "Mushrooms");

const roleList = () => shown<HTMLSelectElement>('.bar select[aria-label="See the site as"]');
const FRIDAY = 5;

/** Undoes one thing the tour changed, wherever the person is now. Safe to call when it was never changed. */
export async function putBack(what: Left): Promise<void> {
  if (what === "times") {
    // Every pickup time left today goes back on the website.
    const day = await api<BoardLook>("/api/staff/board");
    await api("/api/staff/blocks", { date: day.date, all: true, closed: false });
    nudgeBoard();
  } else if (what === "mushrooms") {
    const tick = mushrooms();
    if (tick) {
      if (tick.classList.contains("on")) press(tick);
      return;
    }
    const { settings } = await api<{ settings: { soldOut: string[] } }>("/api/staff/settings");
    if (!settings.soldOut.includes("Mushrooms")) return;
    await api("/api/staff/settings", { soldOut: settings.soldOut.filter((id) => id !== "Mushrooms") });
    forgetSeen();
  } else if (what === "friday") {
    const { settings } = await api<{ settings: { piesPerBlock: { max: number; min: number }[] } }>("/api/staff/settings");
    if (settings.piesPerBlock[FRIDAY]?.max !== 15) return;
    if (fridayMost()) {
      typeInto(fridayMost(), "20");
      window.setTimeout(() => press(shown("#pies .saverow .btn")), 150);
      return;
    }
    await api("/api/staff/settings", { piesPerBlock: settings.piesPerBlock.map((limits, day) => (day === FRIDAY ? { ...limits, max: 20 } : limits)) });
    forgetSeen();
  } else {
    const list = roleList();
    if (list) {
      if (list.value !== "admin") choose(list, "admin");
    } else await api("/api/staff/role", { role: null });
  }
}

// The Orders screen

const danaRow = () => withText<HTMLButtonElement>(".orders-table .linklike", "Dana Whitman");

export const chapters: Chapter[] = [
  {
    id: "board",
    title: "The order board",
    about: "How to read the screen the kitchen works from.",
    steps: [
      {
        path: board,
        title: "This is the order board",
        body: (
          <>
            <p>
              It is a pretend Friday in July, 6:15 in the evening. Every order here is made up, so tap anything you like: nothing is real and nothing can
              break.
            </p>
            <p>The board is the kitchen&apos;s sheet of paper: the evening, top to bottom, in five-minute blocks.</p>
          </>
        ),
      },
      {
        path: board,
        title: "Five-minute blocks",
        target: nowHead,
        body: (
          <>
            <p>
              Each yellow time starts a five-minute block. <b>NOW</b> marks the block the clock is in.
            </p>
            <p>
              On the right, a count such as <b>7/20 pies</b> means seven pies are due in this block, out of the twenty you allow on a Friday. When a block
              is full, online customers are offered the next one.
            </p>
          </>
        ),
      },
      {
        path: board,
        title: "One order",
        target: anOrder,
        body: (
          <>
            <p>Each line is one pie (or a salad or a drink), in the kitchen&apos;s own shorthand. The line underneath is the order itself:</p>
            <ul>
              <li>
                the <b>pickup number</b>, which is simply the time, such as 6:41
              </li>
              <li>the name, or the table for people eating in</li>
              <li>
                <b>OL</b> when it was ordered online
              </li>
              <li>
                <b>PAID</b>, or the amount still to collect
              </li>
            </ul>
          </>
        ),
      },
      {
        path: board,
        title: "The score at the top",
        target: () => shown(".bar .stats"),
        body: (
          <p>
            The clock, and how many pies are <b>waiting</b>, <b>in the oven</b> and <b>out</b> on the day you are looking at. They change as you work.
          </p>
        ),
      },
    ],
  },
  {
    id: "phone",
    title: "Take a phone order",
    about: "Type an order the way the kitchen writes it.",
    steps: [
      {
        path: board,
        title: "The phone rings",
        target: entryBox,
        body: (
          <>
            <p>Someone called Rivera wants a large pepperoni and a large with mushrooms on half, for 6:40. Type this in the box:</p>
            <p>
              <Key>{PHONE_ORDER}</Key>
            </p>
            <ul>
              <li>
                <Key>P</Key> is a large pie, <Key>pep</Key> is pepperoni
              </li>
              <li>
                <Key>/</Key> starts the next pie
              </li>
              <li>
                <Key>640</Key> is the pickup time, then the name
              </li>
            </ul>
          </>
        ),
        done: () => {
          const preview = shown(".entry .preview b")?.textContent ?? "";
          return preview.includes("Pickup") && preview.includes("Rivera");
        },
        auto: () => typeInto(entryBox(), PHONE_ORDER),
        autoLabel: "Type it for me",
      },
      {
        path: board,
        title: "Check it, then add it",
        target: () => shown('.entry button[type="submit"]'),
        body: (
          <>
            <p>
              Under the box the site says what it understood: <b>Pickup 6:40, Rivera · 2 items</b> and the price, worked out for you.
            </p>
            <p>
              If that is right, tap <b>Add</b>.
            </p>
          </>
        ),
        setup: async () => {
          // The typing step was skipped: fill the box in, unless the order is already on the day.
          const box = entryBox();
          if (rivera() || !box || box.value.includes("Rivera")) return;
          if (!(await onTheDay("Rivera")).there) typeInto(box, PHONE_ORDER);
        },
        done: () => rivera() !== null,
      },
      {
        path: board,
        title: "It is on the board",
        target: rivera,
        setup: needRivera,
        body: (
          <>
            <p>
              The order went into the 6:40 block. Tell the caller their pickup number is <b>6:40</b>.
            </p>
            <p>The amount in the box is what to collect when they arrive: it is not paid yet.</p>
            <p>
              An orange <b>SHARED, ASK NAME</b> tag means another order has the same pickup number, so ask for the name as well when they come in.
            </p>
          </>
        ),
      },
      {
        path: board,
        title: "More shorthand",
        target: entryBox,
        body: (
          <>
            <p>The same box takes every kind of order:</p>
            <ul>
              <li>
                <Key>Mp tc wd c3</Key> is a My Pie Tram Car, well done, for table C3
              </li>
              <li>
                <Key>Gf pep</Key> with no time is a walk-in, ready in ten minutes
              </li>
              <li>
                <Key>2 salads</Key>, <Key>2liter coke</Key>, <Key>sl pep</Key> for a slice
              </li>
            </ul>
            <p>
              The full list is under <b>Tour</b> in the top row, to keep by the phone.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: "oven",
    title: "In the oven, out of the oven",
    about: "Mark each pie as it goes in and comes out.",
    steps: [
      {
        path: board,
        title: "The pie goes in",
        target: () => riveraStamps(".stamp.in:not(.on)")[0] ?? rivera(),
        setup: needRivera,
        body: (
          <p>
            When a pie goes in the oven, tap <b>IN</b> beside it. Do it now for Rivera&apos;s pepperoni.
          </p>
        ),
        done: () => riveraStamps(".stamp.in.on").length > 0,
      },
      {
        path: board,
        title: "The pie comes out",
        target: () => riveraStamps(".stamp.in.on + .stamp.out:not(.on)")[0] ?? rivera(),
        setup: needRivera,
        body: (
          <p>
            When it comes out, tap <b>OUT</b>. Everyone looking at a board, on any screen, sees it within a few seconds.
          </p>
        ),
        done: () => riveraStamps(".stamp.out.on").length > 0,
      },
      {
        path: board,
        title: "Tapped the wrong one?",
        target: () => riveraStamps(".stamp.out.on")[0] ?? rivera(),
        setup: needRivera,
        body: (
          <p>
            Tap the same button again to take it back. Try it: tap <b>OUT</b> once more, and the pie is back in the oven.
          </p>
        ),
        note: () => riveraStamps(".stamp.out.on").length,
        done: (before) => riveraStamps(".stamp.out.on").length < (before as number),
      },
      {
        path: board,
        title: "Finish the order",
        target: rivera,
        setup: needRivera,
        body: (
          <p>
            Now bake them both: tap <b>IN</b> and then <b>OUT</b> on each of Rivera&apos;s two pies. When every pie is out, the order turns pale so the
            eye skips it.
          </p>
        ),
        done: () => riveraStamps(".stamp.out").length > 0 && riveraStamps(".stamp.out:not(.on)").length === 0,
        auto: () => {
          for (const button of riveraStamps(".stamp.out:not(.on)")) press(button);
        },
      },
    ],
  },
  {
    id: "edit",
    title: "Change an order",
    about: "Move the time, take payment, hand it over or cancel it.",
    steps: [
      {
        path: board,
        title: "Rivera calls back",
        panel: true,
        target: () => shown(".meta", rivera() ?? undefined) ?? rivera(),
        setup: needRivera,
        body: (
          <p>
            They are running late. Tap the bottom line of the order, where it says <b>Edit order</b>.
          </p>
        ),
        done: riveraOpen,
      },
      {
        path: board,
        title: "Change the time",
        target: riveraText,
        setup: needRivera,
        reveal: openRivera,
        body: (
          <>
            <p>This is the order as the kitchen wrote it: one pie on each line, and the time and name on the last line.</p>
            <p>
              Change <Key>640</Key> to <Key>650</Key>. You can change the pies here the same way.
            </p>
          </>
        ),
        done: () => /\b6:?50\b/.test(riveraText()?.value ?? ""),
        auto: () => {
          const box = riveraText();
          if (!box) return;
          const changed = box.value.replace(/\b6:?40\b/, "650");
          typeInto(box, changed === box.value ? `${box.value.trim()}\n650 Rivera` : changed);
        },
        autoLabel: "Type it for me",
      },
      {
        path: board,
        title: "Save it",
        target: () => riveraButton("Save changes"),
        reveal: openRivera,
        body: (
          <p>
            Tap <b>Save changes</b>. The order moves to the 6:50 block on every screen.
          </p>
        ),
        done: () => riveraOpen() && (shown(".drawer h2")?.textContent ?? "").startsWith("6:50"),
      },
      {
        path: board,
        title: "They pay at the counter",
        target: () => riveraButton("Mark paid") ?? riveraButton("Mark not paid"),
        reveal: openRivera,
        body: (
          <>
            <p>
              Rivera arrives and pays at the register. Tap <b>Mark paid</b>, and the amount on the board becomes PAID.
            </p>
            <p>
              <b>Cancel this order</b>, in red underneath, takes an order off the board. It always asks you first.
            </p>
          </>
        ),
        done: () => riveraButton("Mark not paid") !== null,
      },
      {
        path: board,
        title: "If they cancel",
        target: () => riveraButton("Cancel this order"),
        reveal: openRivera,
        body: (
          <>
            <p>
              <b>Cancel this order</b> takes an order off the board. It asks you first, so a slip of the finger does nothing, and a cancelled order is
              still kept in the order history.
            </p>
            <p>When an online order was paid by card, only an admin can cancel it, and the money goes back to the card.</p>
            <p>Rivera is not cancelling, so leave it and tap Next.</p>
          </>
        ),
      },
      {
        path: board,
        title: "Hand it over",
        target: () => riveraButton("Done, handed over"),
        reveal: openRivera,
        body: (
          <p>
            The pies are in their hands. Tap <b>Done, handed over</b>.
          </p>
        ),
        done: () => {
          const order = rivera();
          return order === null ? drawer() === null : withText(".chip", "DONE", order) !== null;
        },
      },
      {
        path: board,
        title: "A finished order",
        target: rivera,
        body: (
          <p>
            Rivera&apos;s order now says <b>PAID</b> and <b>DONE</b>, in the 6:50 block. A finished order stays on the board for the rest of the day, and every order, finished or cancelled, is kept in the order history.
          </p>
        ),
      },
    ],
  },
  {
    id: "online",
    title: "Online orders",
    about: "What arrives by itself, and how to slow it down when it is busy.",
    steps: [
      {
        path: board,
        title: "Hear them arrive",
        target: () => dayButton("Sound off") ?? dayButton("Sound on"),
        body: (
          <p>
            Online orders land on the board by themselves. Tap <b>Sound off</b> to switch the sound on, and this screen chimes each time one arrives.
          </p>
        ),
        done: () => dayButton("Sound on") !== null,
      },
      {
        path: board,
        title: "Here comes one",
        body: (
          <p>
            Let&apos;s pretend a customer has just ordered and paid on the website. Tap <b>Send one in</b>, just below.
          </p>
        ),
        done: () => dana() !== null,
        auto: async () => {
          await api("/api/practice", { action: "onlineOrder" });
          nudgeBoard();
        },
        autoLabel: "Send one in",
      },
      {
        path: board,
        title: "An online order",
        target: dana,
        setup: needDana,
        body: (
          <>
            <p>
              <b>OL</b> means it came from the website, and <b>PAID</b> means the card has already been charged: there is nothing to collect.
            </p>
            <p>
              The site gave Dana Whitman this pickup number by itself, in a block that still had room. The customer has it on their phone and in an email.
            </p>
          </>
        ),
      },
      {
        path: board,
        title: "Close one busy time",
        target: () => shown(".board .block.after-now .online-toggle:not(.closed)"),
        body: (
          <p>
            Each block still to come has an <b>Online</b> button. Tap one, and online customers can no longer choose that time. Staff can still add orders to it.
          </p>
        ),
        note: () => count(".board .online-toggle.closed"),
        done: (before) => count(".board .online-toggle.closed") > (before as number),
        leaves: "times",
      },
      {
        path: board,
        title: "Open it again",
        target: () => shown(".board .online-toggle.closed"),
        body: (
          <p>
            A closed time is struck through. Tap <b>Online</b> again to open it.
          </p>
        ),
        note: () => count(".board .online-toggle.closed"),
        done: (before) => count(".board .online-toggle.closed") < (before as number),
        restores: "times",
      },
      {
        path: board,
        title: "Slammed? Pause everything",
        target: () => dayButton("Pause online orders") ?? dayButton("Online orders paused: turn back on"),
        body: (
          <p>
            <b>Pause online orders</b> closes every time left today in one tap. The website shows today as fully booked and offers customers the next day you are open.
          </p>
        ),
        done: () => dayButton("Online orders paused: turn back on") !== null,
        leaves: "times",
      },
      {
        path: board,
        title: "Turn it back on",
        target: () => dayButton("Online orders paused: turn back on") ?? dayButton("Pause online orders"),
        body: (
          <p>
            The button stays red so nobody forgets. Tap it again and online ordering is open.
          </p>
        ),
        done: () => dayButton("Pause online orders") !== null,
        restores: "times",
      },
    ],
  },
  {
    id: "views",
    title: "Ways to look at the board",
    about: "Hide what is finished, see more at once, look at another day.",
    steps: [
      {
        path: board,
        title: "Hide what is finished",
        target: () => dayButton("Hide finished"),
        body: (
          <p>
            On a busy night, tap <b>Hide finished</b> to see only what still needs doing.
          </p>
        ),
        done: () => dayButton("Hide finished")?.getAttribute("aria-pressed") === "true",
      },
      {
        path: board,
        title: "Bring it back",
        target: () => dayButton("Hide finished"),
        body: <p>Tap it again and the finished orders are back.</p>,
        done: () => dayButton("Hide finished")?.getAttribute("aria-pressed") === "false",
      },
      {
        path: board,
        title: "Side by side",
        target: () => dayButton("Side by side"),
        body: (
          <p>
            On a wide screen, <b>Side by side</b> lays the blocks out in columns, like sheets pinned along a wall. Tap it.
          </p>
        ),
        done: () => dayButton("Side by side")?.getAttribute("aria-pressed") === "true",
      },
      {
        path: board,
        title: "And back to the list",
        target: () => dayButton("Side by side"),
        body: <p>Tap it again for the list. Each screen remembers its own choice, so the kitchen and the counter can differ.</p>,
        done: () => dayButton("Side by side")?.getAttribute("aria-pressed") === "false",
      },
      {
        path: board,
        title: "Other days",
        target: () => shown(".daybar"),
        body: (
          <p>
            The arrows beside the date show tomorrow&apos;s orders, or last night&apos;s. <b>Back to today</b> returns from another day, and <b>Jump to now</b> scrolls today&apos;s board to the current time.
          </p>
        ),
      },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    about: "Sold-out items, how many pies a block takes, hours and more.",
    steps: [
      {
        path: "/staff/settings",
        title: "Settings",
        target: () => shown(".page .jump"),
        body: (
          <p>
            Everything you can change without calling anyone. Each box saves on its own, and these buttons jump to each box. Employees can only mark things sold out, managers can change the first five boxes, and admins can change them all.
          </p>
        ),
      },
      {
        path: "/staff/settings",
        title: "Sold out today",
        target: mushrooms,
        body: (
          <p>
            Run out of mushrooms? Tick <b>Mushrooms</b>. It is saved at once, and customers ordering online can no longer add mushrooms to a pie. A specialty pie is stopped by ticking the pie itself.
          </p>
        ),
        done: () => mushrooms()?.classList.contains("on") === true,
        leaves: "mushrooms",
      },
      {
        path: "/staff/settings",
        title: "Back in stock",
        target: mushrooms,
        body: (
          <p>
            Untick it when more arrive. Sold-out items stay sold out until someone unticks them, so clear the list at the end of the night.
          </p>
        ),
        done: () => mushrooms() !== null && !mushrooms()!.classList.contains("on"),
        restores: "mushrooms",
      },
      {
        path: "/staff/settings",
        title: "Pies per block",
        target: () => shown("#pies"),
        body: (
          <>
            <p>How much the kitchen takes in five minutes, for each day of the week.</p>
            <ul>
              <li>
                <b>Most pies</b>: a block is full at this number
              </li>
              <li>
                <b>Share numbers until</b>: a block has five pickup numbers, one for each minute. Once all five are taken, online orders start sharing a number, until the block holds about this many pies. The board marks those orders SHARED, ASK NAME.
              </li>
            </ul>
          </>
        ),
      },
      {
        path: "/staff/settings",
        title: "A lighter Friday",
        target: fridayMost,
        body: (
          <p>
            Say you are short-handed this Friday. Change Friday&apos;s <b>Most pies</b> from 20 to <Key>15</Key>.
          </p>
        ),
        done: () => fridayMost()?.value.trim() === "15",
        auto: () => typeInto(fridayMost(), "15"),
        autoLabel: "Type it for me",
      },
      {
        path: "/staff/settings",
        title: "Save it",
        target: () => shown("#pies .saverow .btn"),
        body: (
          <p>
            Tap <b>Save</b>. From that moment the website offers Friday customers a later time once a block holds 15 pies.
          </p>
        ),
        done: () => fridayMost()?.value.trim() === "15" && piesSaved(),
        leaves: "friday",
      },
      {
        path: "/staff/settings",
        title: "Put it back",
        target: fridayMost,
        body: (
          <p>
            Now set Friday back to <Key>20</Key> and tap <b>Save</b> again.
          </p>
        ),
        done: () => fridayMost()?.value.trim() === "20" && piesSaved(),
        auto: () => {
          typeInto(fridayMost(), "20");
          window.setTimeout(() => press(shown("#pies .saverow .btn")), 150);
        },
        restores: "friday",
      },
      {
        path: "/staff/settings",
        title: "Lead times",
        target: () => shown("#lead"),
        body: (
          <p>
            How soon a pie can be ready: the shortest wait for an online pickup, the wait for orders taken at a table or the counter, and how soon after opening and before closing the first and last pickup times are.
          </p>
        ),
      },
      {
        path: "/staff/settings",
        title: "Opening hours",
        target: () => shown("#hours"),
        body: (
          <p>
            The hours for each day of the week. The website and online ordering follow them. Once Square is connected they are kept in step with the hours in Square, whichever one you change.
          </p>
        ),
      },
      {
        path: "/staff/settings",
        title: "Special days",
        target: () => shown("#special"),
        body: <p>One-off days: closed for a private party, open late on the Fourth of July. A special day wins over the usual hours.</p>,
      },
      {
        path: "/staff/settings",
        title: "The big switches",
        target: () => shown("#switches") ?? shown("#special"),
        body: (
          <p>
            Admins also have the season (the closed-for-winter message), the switches for online, table and counter ordering, and the rules for online
            orders such as how far ahead people may order.
          </p>
        ),
      },
    ],
  },
  {
    id: "orders",
    title: "Find an order, give a refund",
    about: "The history of every order, and money back to a card.",
    steps: [
      {
        path: "/staff/orders",
        title: "Every order, any day",
        target: () => shown(".page .tiles"),
        setup: needDana,
        body: (
          <p>
            The Orders screen lists the whole day with its totals: orders, pies and money. Cancelled orders are kept here too.
          </p>
        ),
      },
      {
        path: "/staff/orders",
        title: "Find one",
        target: () => shown<HTMLInputElement>("#orders-q"),
        setup: needDana,
        body: (
          <p>
            A customer calls about an order. Type their name, phone number, email or order code. Try <Key>Whitman</Key>, then tap <b>Search</b>.
          </p>
        ),
        done: () => (shown(".daybar .day")?.textContent ?? "").startsWith("Search:") && danaRow() !== null,
        auto: () => {
          typeInto(shown<HTMLInputElement>("#orders-q"), "Whitman");
          window.setTimeout(() => press(shown(".orders-search button")), 150);
        },
      },
      {
        path: "/staff/orders",
        title: "Open it",
        panel: true,
        target: () => danaRow() ?? shown(".orders-table .linklike"),
        body: <p>Tap the name to open the order.</p>,
        done: () => drawer() !== null,
      },
      {
        path: "/staff/orders",
        title: "Refunds and the record",
        target: () => shown(".drawer .extras") ?? drawer(),
        reveal: () => press(danaRow() ?? shown(".orders-table .linklike")),
        body: (
          <>
            <p>Here an admin can send money back to the customer&apos;s card: all of it, or part, such as one pie that was wrong.</p>
            <p>
              Below that is <b>What happened to this order</b>: who changed what, and when.
            </p>
          </>
        ),
      },
      {
        path: "/staff/orders",
        title: "Close it",
        panel: true,
        target: () => drawerButton("Close"),
        body: (
          <p>
            Tap <b>Close</b>.
          </p>
        ),
        done: () => drawer() === null,
      },
      {
        path: "/staff/orders",
        title: "Back to the day",
        target: () => dayButton("Back to the day") ?? shown(".daybar"),
        body: (
          <p>
            Tap <b>Back to the day</b> to leave the search. The arrows and the date box show any other day.
          </p>
        ),
        done: () => !(shown(".daybar .day")?.textContent ?? "").startsWith("Search:"),
      },
    ],
  },
  {
    id: "office",
    title: "The office screens",
    about: "Emails, reports, table codes, logins and what each role sees.",
    steps: [
      {
        path: "/staff/emails",
        title: "Emails",
        target: () => shown(".page .card"),
        body: (
          <p>
            Every email the site writes to a customer is kept here: confirmations, cancellations, password links. If a customer says they never got
            theirs, this is where to look.
          </p>
        ),
      },
      {
        path: "/staff/reports",
        title: "Reports",
        target: () => shown(".page .tiles") ?? shown(".page .card"),
        body: (
          <p>
            Sales for today, the last week or month, or any dates you choose: orders, pies, money, tips, the rush by hour and what was ordered most.
          </p>
        ),
      },
      {
        path: "/staff/tables",
        title: "Table codes",
        target: () => shown(".codes .code-card") ?? shown(".page .card"),
        body: (
          <p>
            A printable code for each table and one for the counter. A guest scans it with their phone and orders for that table. Ordering at tables is
            switched off until you turn it on in Settings.
          </p>
        ),
      },
      {
        path: "/staff/logins",
        title: "Logins",
        target: () => shown(".logins-table") ?? shown(".page .card"),
        body: (
          <>
            <p>On the real site everyone has their own sign-in, and each one is an employee, a manager or an admin.</p>
            <p>Add someone here and the site gives you a starting passcode to hand them. Switch a login off when someone leaves.</p>
          </>
        ),
      },
      {
        path: "/staff/logins",
        title: "See what an employee sees",
        target: () => roleList(),
        body: (
          <p>
            This list lets an admin look at the site as a manager or an employee would. Choose <b>Employee</b>.
          </p>
        ),
        done: () => roleList()?.value === "employee",
        auto: () => choose(roleList(), "employee"),
        leaves: "employee",
      },
      {
        path: "/staff/logins",
        title: "Fewer screens",
        target: () => roleList(),
        body: (
          <p>
            An employee has the board, orders, emails, and Settings, where they can mark things sold out and nothing else. Reports, table codes and logins are gone, and this
            screen says so. Choose <b>Admin</b> to come back.
          </p>
        ),
        done: () => roleList()?.value === "admin",
        auto: () => choose(roleList(), "admin"),
        restores: "employee",
      },
      {
        path: "/staff/practice",
        title: "Practice nights",
        target: () => shown(".page .card"),
        body: (
          <p>
            This screen exists only on the practice site. Start a busy Friday, let the pretend kitchen run or do it all yourself, speed the clock up, and
            wipe the pretend orders when you are done.
          </p>
        ),
      },
    ],
  },
  {
    id: "customer",
    title: "Be the customer",
    about: "Order a pie on the website and watch it arrive.",
    steps: [
      {
        path: board,
        title: "Now order one yourself",
        body: (
          <>
            <p>
              <a className="btn" href="/order" target="_blank" rel="noreferrer">
                Open the website&apos;s order page
              </a>
            </p>
            <p>It opens beside this one. Build a pie, choose a time today and pay with the practice card:</p>
            <p>
              <Key>4111 1111 1111 1111</Key>, any date still to come, <Key>111</Key>, any five-digit ZIP code.
            </p>
            <p>Then come back here: your order will be on the board, marked OL and PAID.</p>
          </>
        ),
        note: () => count(".board .chip.ol"),
        done: (before) => count(".board .chip.ol") > (before as number),
      },
    ],
  },
];

export const stepTotal = chapters.reduce((sum, chapter) => sum + chapter.steps.length, 0);

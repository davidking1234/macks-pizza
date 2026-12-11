/**
 * What the tour teaches, step by step.
 *
 * Each step happens on one of the real staff screens. It can point at
 * something (`target`), and it can tell when the person has done what was
 * asked (`done`) so the tour moves on by itself. A step with no `done` just
 * explains and waits for Next.
 *
 * The tour follows one made-up phone order from the call to the hand-over,
 * and one made-up online order. Their customers come from `casts` (Rivera
 * and Dana Whitman, unless someone else's tour has those tonight), names
 * nobody else on a practice night has. The code below calls the phone
 * customer "rivera" and the online one "dana" whoever they are this time.
 */

import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { casts, type Cast } from "@/lib/tour-cast";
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
  /** The step waits for this before it begins (the board having loaded, say). */
  ready?: () => boolean;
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

/** The two customers this tour follows. `Tour.tsx` sets them when a tour starts or is picked up again. */
let cast: Cast = casts[0];
export function setCast(next: Cast | null | undefined): void {
  cast = casts.find((one) => one.phone === next?.phone) ?? casts[0];
}

const phoneOrder = () => `P pep / P 1/2 mush 640 ${cast.phone}`;

const Key = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;
/** The phone customer's name, and the online customer's, in a card's words. */
const Who = () => <>{cast.phone}</>;
const Web = () => <>{cast.online}</>;
const PhoneOrder = () => <Key>{phoneOrder()}</Key>;

// The board

const board = "/staff";
const nowHead = () => shown(".board .block.is-now .block-head") ?? shown(".board .block.after-now .block-head");
const anOrder = () => shown(".board .block.is-now .order:not(.done), .board .block.after-now .order:not(.done)") ?? shown(".board .order");
const dayButton = (name: string) => withText<HTMLButtonElement>(".daybar button", name);
const entryBox = () => shown<HTMLInputElement>(".entry input");

function card(name: string): HTMLElement | null {
  return withText(".board .order .who", name)?.closest<HTMLElement>(".order") ?? null;
}
const rivera = () => card(cast.phone);
const dana = () => card(cast.online);
/** The bottom line of Rivera's order, which opens it. Never another order's. */
const riveraLine = () => {
  const order = rivera();
  return order ? (shown(".meta", order) ?? order) : null;
};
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

/** The tour customers whose orders are on today's board, whoever's tour made them. */
export async function castsInUse(): Promise<Cast[]> {
  const day = await api<BoardLook>("/api/staff/board");
  const names = new Set(day.orders.map((order) => order.name));
  return casts.filter((one) => names.has(one.phone) || names.has(one.online) || names.has(one.guest));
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
  const day = await onTheDay(cast.phone);
  if (!day.there) await api("/api/staff/orders", { text: phoneOrder(), date: day.date });
  nudgeBoard();
}

/** Makes sure the pretend online order has arrived. */
async function needDana(): Promise<void> {
  showFinished();
  if (dana()) return;
  if (!(await onTheDay(cast.online)).there) await api("/api/practice", { action: "onlineOrder", name: cast.online });
  nudgeBoard();
}

// The panel that opens for one order

const drawer = () => shown(".drawer");
const drawerButton = (name: string) => withText<HTMLButtonElement>(".drawer .btn", name);
/** True when the panel that is open is Rivera's, not some other order's. */
const riveraOpen = () => (shown(".drawer h2")?.textContent ?? "").includes(cast.phone);
const riveraButton = (name: string) => (riveraOpen() ? drawerButton(name) : null);
const riveraText = () => (riveraOpen() ? shown<HTMLTextAreaElement>(".drawer textarea") : null);
const openRivera = () => {
  if (riveraOpen()) return;
  // Some other order's panel is in the way: close it, then open the right one.
  const other = drawer() !== null;
  if (other) press(drawerButton("Close"));
  window.setTimeout(() => press(riveraLine()), other ? 200 : 0);
};

/** The names on the online orders on show, and the one the person placed themselves in the last chapter. */
const onlineNames = () => shownAll(".board .order").filter((order) => shown(".chip.ol", order) !== null).map((order) => shown(".who", order)?.textContent?.trim() ?? "");
let yours = "";

/** True once the "are you sure" question has been on screen during the cancelling step. */
let sawQuestion = false;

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
    // Friday goes back to what the tour found: 20 pies, sharing numbers until 15.
    const { settings } = await api<{ settings: { piesPerBlock: { max: number; min: number }[] } }>("/api/staff/settings");
    const friday = settings.piesPerBlock[FRIDAY];
    if (!friday || (friday.max === 20 && friday.min === 15)) return;
    const share = shown<HTMLInputElement>('#pies input[aria-label="Friday share numbers until"]');
    if (fridayMost() && share) {
      typeInto(fridayMost(), "20");
      typeInto(share, "15");
      window.setTimeout(() => press(shown("#pies .saverow .btn")), 150);
      return;
    }
    await api("/api/staff/settings", { piesPerBlock: settings.piesPerBlock.map((limits, day) => (day === FRIDAY ? { max: 20, min: 15 } : limits)) });
    forgetSeen();
  } else {
    // The first choice in the list is the person's own role.
    const list = roleList();
    const own = list?.options[0]?.value;
    if (list && own) {
      if (list.value !== own) choose(list, own);
    } else if (!list) await api("/api/staff/role", { role: null });
  }
}

// The Orders screen

const danaRow = () => withText<HTMLButtonElement>(".orders-table .linklike", cast.online);

/** The last card: what it says depends on whether the person did place an order. */
function YourOrder() {
  if (!yours) {
    return (
      <p>
        When a customer orders on the website, the order arrives on the board by itself, marked <b>OL</b> for online and <b>PAID</b>. To try it
        yourself any time, choose <b>Open the customer site</b> from the list at the top right.
      </p>
    );
  }
  if (yours === cast.guest) {
    return (
      <p>
        The tour placed this one for you. It arrived by itself, marked <b>OL</b> for online and <b>PAID</b>, and the kitchen bakes it like any other.
        To place one yourself any time, choose <b>Open the customer site</b> from the list at the top right.
      </p>
    );
  }
  return (
    <p>
      Your order arrived by itself, marked <b>OL</b> for online and <b>PAID</b>, in the block the website gave you. The kitchen bakes it like any other,
      and you got the same confirmation a real customer would.
    </p>
  );
}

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
              break. (On a laptop, &ldquo;tap&rdquo; means click.)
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
            <p>
              A customer named <Who /> calls and orders a large pepperoni and a large with mushrooms on half, for pickup at 6:40. Type this in the box:
            </p>
            <p>
              <PhoneOrder />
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
          return preview.includes("Pickup") && preview.includes(cast.phone);
        },
        auto: () => typeInto(entryBox(), phoneOrder()),
        autoLabel: "Type it for me",
      },
      {
        path: board,
        title: "Check it, then add it",
        target: () => shown('.entry button[type="submit"]'),
        body: (
          <>
            <p>
              Under the box the site says what it understood: <b>
                Pickup 6:40, <Who /> · 2 items
              </b> and the price, worked out for you.
            </p>
            <p>
              If that is right, tap <b>Add</b>.
            </p>
          </>
        ),
        setup: async () => {
          // The typing step was skipped: fill the box in, unless the order is already on the day.
          const box = entryBox();
          if (rivera() || !box || box.value.includes(cast.phone)) return;
          if (!(await onTheDay(cast.phone)).there) typeInto(box, phoneOrder());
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
            When a pie goes in the oven, tap <b>IN</b> beside it. Do it now for <Who />
            &apos;s pepperoni.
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
            Now finish both pies. One that is already in the oven only needs <b>OUT</b>; the other needs <b>IN</b>, then <b>OUT</b>. When every pie is
            out, the order turns pale so the eye skips it.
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
        title: "They call back",
        panel: true,
        target: riveraLine,
        setup: needRivera,
        body: (
          <p>
            <Who /> is on the phone again. Tap the bottom line of the order, where it says <b>Edit order</b>.
          </p>
        ),
        done: riveraOpen,
      },
      {
        path: board,
        title: "Add to the order",
        target: riveraText,
        setup: needRivera,
        reveal: openRivera,
        body: (
          <>
            <p>This is the order as the kitchen wrote it: one thing on each line, with the time and name after the last pie.</p>
            <p>
              They want a bottle of Coke as well. Tap at the very end of the writing, press Enter, and type <Key>2liter coke</Key> on the new line.
            </p>
            <p>Pies are changed the same way: retype a line, or delete it.</p>
          </>
        ),
        done: () => /coke/i.test(riveraText()?.value ?? ""),
        auto: () => {
          const box = riveraText();
          if (!box || /coke/i.test(box.value)) return;
          typeInto(box, `${box.value.trim()}\n2liter coke`);
        },
        autoLabel: "Type it for me",
      },
      {
        path: board,
        title: "Change the time",
        target: riveraText,
        setup: needRivera,
        reveal: openRivera,
        body: (
          <p>
            And they are running late. On the last line, change <Key>640</Key> to <Key>650</Key>.
          </p>
        ),
        done: () => /\b6:?50\b/.test(riveraText()?.value ?? ""),
        auto: () => {
          const box = riveraText();
          if (!box) return;
          const changed = box.value.replace(/\b6:?40\b/, "650");
          typeInto(box, changed === box.value ? `${box.value.trim()}\n650 ${cast.phone}` : changed);
        },
        autoLabel: "Type it for me",
      },
      {
        path: board,
        title: "Save it",
        // The button is grey until something has been changed.
        target: () => {
          const save = riveraButton("Save changes");
          return save && !save.disabled ? save : null;
        },
        // The page was loaded again and what was typed is gone: open the order and type the new time back in.
        reveal: () => {
          openRivera();
          window.setTimeout(() => {
            const box = riveraText();
            if (box && !/\b6:?50\b/.test(box.value)) typeInto(box, box.value.replace(/\b6:?40\b/, "650"));
          }, 600);
        },
        body: (
          <p>
            Tap <b>Save changes</b>. The order moves to the 6:50 block on every screen, and the amount to collect is worked out again.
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
              <Who /> arrives and pays at the register. Tap <b>Mark paid</b>, and the amount on the board becomes PAID.
            </p>
            <p>Online orders are paid by card already, so this is only for phone, table and counter orders.</p>
          </>
        ),
        done: () => riveraButton("Mark not paid") !== null,
      },
      {
        path: board,
        title: "If they cancel",
        target: () => drawerButton("Keep it") ?? riveraButton("Cancel this order"),
        setup: needRivera,
        reveal: openRivera,
        body: (
          <>
            <p>
              <b>Cancel this order</b> takes an order off the board. It asks first, so a slip of the finger does nothing. Tap it to see the question,
              then tap <b>Keep it</b>.
            </p>
            <p>
              A canceled order is still kept in the order history. When an online order was paid by card, only an admin can cancel it, and the money
              goes back to the card.
            </p>
          </>
        ),
        note: () => {
          sawQuestion = false;
        },
        done: () => {
          if (drawerButton("Keep it")) sawQuestion = true;
          // Someone who goes ahead and cancels it has learned it too: the next step writes the order again.
          return sawQuestion && (riveraButton("Cancel this order") !== null || rivera() === null);
        },
        auto: () => {
          press(riveraButton("Cancel this order"));
          window.setTimeout(() => press(drawerButton("Keep it")), 1400);
        },
        autoLabel: "Show me",
      },
      {
        path: board,
        title: "Hand it over",
        target: () => riveraButton("Done, handed over"),
        setup: needRivera,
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
        setup: needRivera,
        body: (
          <p>
            Once it is handed over the order says <b>DONE</b> and turns pale. A finished order stays on the board for the rest of the day, and every
            order, finished or canceled, is kept in the order history.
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
            Online orders land on the board by themselves. The button says <b>Sound off</b> because the sound is off now. Tap it, and this screen
            chimes each time an order arrives.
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
          await api("/api/practice", { action: "onlineOrder", name: cast.online });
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
              The site gave <Web /> this pickup number by itself, in a block that still had room. The customer has it on their phone and in an email.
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
            Run out of mushrooms? Check the box for <b>Mushrooms</b>. It is saved at once, and customers ordering online can no longer add mushrooms to a pie.
            A specialty pie is stopped by checking the pie itself.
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
            Uncheck it when more arrive. Sold-out items stay sold out until someone unchecks them, so clear the list at the end of the night.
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
            Say you are short-handed on Fridays for a while. Change Friday&apos;s <b>Most pies</b> from 20 to <Key>15</Key>. It applies to every
            Friday until someone changes it back.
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
            Now set Friday back to <Key>20</Key>.
          </p>
        ),
        done: () => fridayMost()?.value.trim() === "20",
        auto: () => typeInto(fridayMost(), "20"),
        autoLabel: "Type it for me",
      },
      {
        path: "/staff/settings",
        title: "Save again",
        target: () => shown("#pies .saverow .btn"),
        body: (
          <p>
            Tap <b>Save</b> once more, and Friday is back to 20.
          </p>
        ),
        done: () => fridayMost()?.value.trim() === "20" && piesSaved(),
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
            <p>It opens in a new tab. Build a pie, choose a pickup time today, and at the checkout pay with the practice card:</p>
            <ul>
              <li>
                card number <Key>4111 1111 1111 1111</Key>
              </li>
              <li>
                expiry: any month and year still to come, such as <Key>12/29</Key>
              </li>
              <li>
                security code <Key>111</Key>, and any five-digit ZIP code
              </li>
            </ul>
            <p>
              Then come back to this tab. The tour will show you your order on the board. Short of time? Tap <b>Order one for me</b> and the tour
              sends one in.
            </p>
          </>
        ),
        // Only orders that arrive after the board has been read count as yours.
        ready: () => shown(".board .block") !== null,
        note: () => {
          yours = "";
          return onlineNames();
        },
        done: (before) => {
          const fresh = onlineNames().find((name) => !(before as string[]).includes(name));
          if (fresh) yours = fresh;
          return fresh !== undefined;
        },
        auto: async () => {
          await api("/api/practice", { action: "onlineOrder", name: cast.guest });
          nudgeBoard();
        },
        autoLabel: "Order one for me",
      },
      {
        path: board,
        title: "There it is",
        target: () => (yours ? card(yours) : null),
        body: <YourOrder />,
      },
    ],
  },
];

export const stepTotal = chapters.reduce((sum, chapter) => sum + chapter.steps.length, 0);

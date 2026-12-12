/**
 * What the tour teaches, step by step.
 *
 * Each step happens on one of the real staff screens. It can point at
 * something (`target`), and it can tell when the person has done what was
 * asked (`done`) so the tour moves on by itself. A step with no `done` just
 * explains and waits for Next. A step that asks for something always has one
 * button that does it for the person (`auto`, or a tap on `target`).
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
 * person passes that later step by or leaves the tour in between.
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
  /** Doing this step changes this on the practice site, for a later step to put back. */
  leaves?: Left;
  /** Doing this step puts it back. */
  restores?: Left;
  /** The step changes this and puts it back itself (tap it, then tap it again). Left halfway, the tour puts it back. */
  tidy?: Left;
  /** For a step in two halves: true once the first half is done. The card then shows `halfText`. */
  half?: () => boolean;
  halfText?: ReactNode;
  /** The card keeps clear of this (the whole order, the whole section) while the ring goes round `target`. */
  avoid?: () => HTMLElement | null;
  /** The step is left out when this is false. */
  when?: () => boolean;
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

/** True when the day has this customer's order and it has not been canceled. */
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

/** The order's writing once the callback's changes are in: ten minutes later, and a Coke. */
const changed = (text: string) => /coke/i.test(text) && /\b6:?50\b/.test(text);
function withChanges(text: string): string {
  let next = text.replace(/\b6:?40\b/, "650");
  if (!/\b6:?50\b/.test(next)) next = `${next.trim()}\n650 ${cast.phone}`;
  return /coke/i.test(next) ? next : `${next.trim()}\n2liter coke`;
}

// Steps in two halves: tap it, then tap it again

/** How long the tour leaves between the two halves when it does a step for the person, so they see the first. */
const BETWEEN_MS = 1300;
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Which two-half step is on show, and whether its first half has been seen. */
const twice = { id: "", once: false };
const begin = (id: string) => {
  twice.id = id;
  twice.once = false;
};
const once = (id: string) => twice.id === id && twice.once;
/** Notes the first half the moment it is true, and says whether it has ever been. */
function sawOnce(id: string, now: boolean): boolean {
  if (twice.id === id && now) twice.once = true;
  return once(id);
}
const pressed = (name: string) => dayButton(name)?.getAttribute("aria-pressed") === "true";
async function tapTwice(find: () => HTMLElement | null, id: string): Promise<void> {
  if (!once(id)) {
    press(find());
    await wait(BETWEEN_MS);
  }
  press(find());
}

// Settings

const fridayMost = () => shown<HTMLInputElement>('#pies input[aria-label="Friday most pies"]');
const piesSaved = () => shown("#pies .saverow .ok") !== null;
const mushrooms = () => withText("#sold-out .tick", "Mushrooms");

const roleList = () => shown<HTMLSelectElement>('.bar select[aria-label="View as"]');
/** Types Friday's most pies and saves it, with a pause to see the number change. */
async function setFriday(most: string): Promise<void> {
  if (fridayMost()?.value.trim() !== most) {
    typeInto(fridayMost(), most);
    await wait(BETWEEN_MS / 2);
  }
  press(shown("#pies .saverow .btn"));
}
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
const webSurname = () => cast.online.split(" ").pop() ?? cast.online;
const WebSurname = () => <>{webSurname()}</>;

/** The last card: what it says depends on whether the person did place an order. */
function YourOrder() {
  if (!yours) {
    return (
      <p>
        When a customer orders on the website, the order arrives on the board by itself, marked <b>OL</b> for online and <b>PAID</b>. To try it
        yourself any time, tap <b>Customer site</b> at the top right.
      </p>
    );
  }
  if (yours === cast.guest) {
    return (
      <p>
        The tour placed this one for you. It arrived by itself, marked <b>OL</b> for online and <b>PAID</b>, and the kitchen bakes it like any other.
        To place one yourself any time, tap <b>Customer site</b> at the top right.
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
              It&apos;s a pretend Friday in July, 6:15 in the evening. Every order here is made up, so tap anything you like: nothing is real and nothing
              can break. (On a laptop, &ldquo;tap&rdquo; means click.)
            </p>
            <p>The board is the kitchen&apos;s sheet of paper: the whole evening, top to bottom, in five-minute blocks.</p>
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
              On the right, a count such as <b>5/20 pies</b> means 5 pies are due in that block, out of the 20 you allow on a Friday. When a block is
              full, online customers are offered the next one.
            </p>
            <p>
              The counts at the very top of the screen show how many pies are <b>waiting</b>, <b>in the oven</b> and <b>out</b>.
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
            <p>Each line is one pie (or a salad or a drink) in the kitchen&apos;s own shorthand. The bottom line says whose order it is:</p>
            <ul>
              <li>
                the <b>pickup number</b>, which is just the pickup time, such as 6:41
              </li>
              <li>the name, or the table for people eating in</li>
              <li>
                <b>OL</b> if it was ordered online
              </li>
              <li>
                <b>PAID</b>, or the amount still owed
              </li>
            </ul>
          </>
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
                <Key>1/2 mush</Key> is mushrooms on half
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
              Under the box, the site shows what it understood: <b>
                Pickup · <Who /> · 2 items
              </b> and the price, worked out for you.
            </p>
            <p>
              If that&apos;s right, tap <b>Add</b>.
            </p>
          </>
        ),
        setup: async () => {
          // The typing step was passed over: fill the box in, unless the order is already on the day.
          const box = entryBox();
          if (rivera() || !box || box.value.includes(cast.phone)) return;
          if (!(await onTheDay(cast.phone)).there) typeInto(box, phoneOrder());
        },
        done: () => rivera() !== null,
      },
      {
        path: board,
        title: "It's on the board",
        target: rivera,
        setup: needRivera,
        body: (
          <>
            <p>
              The order went into the 6:40 block. Tell the caller their pickup number is <b>640</b> for 6:40 PM.
            </p>
            <p>The dollar amount next to the name is what they owe at pickup. It isn&apos;t paid yet.</p>
            <p>
              If you see an orange <b>SHARED, ASK NAME</b> tag (yours may have one), another order has the same pickup number, so ask for the name too
              when they come in.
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
                <Key>Gf pep</Key> (gluten-free pepperoni) with no time is a walk-in, ready in 10 minutes
              </li>
              <li>
                <Key>2 salads</Key>, <Key>2liter coke</Key>, <Key>sl pep</Key> for a slice
              </li>
            </ul>
            <p>
              The full list is on the <b>Tour</b> screen, in the top row, to keep by the phone.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: "edit",
    title: "Change an order",
    about: "Add to it, move the pickup time, or cancel it.",
    steps: [
      {
        path: board,
        title: "They call back",
        panel: true,
        target: riveraLine,
        setup: needRivera,
        body: (
          <p>
            <Who /> is on the phone again. Tap <b>Edit order</b> on their order (it&apos;s on the bottom line).
          </p>
        ),
        done: riveraOpen,
      },
      {
        path: board,
        title: "Add a Coke, move the time",
        target: riveraText,
        setup: needRivera,
        reveal: openRivera,
        body: (
          <>
            <p>This is the order the way it was typed, one item per line. They&apos;d like a 2-liter Coke too, and they&apos;re running late:</p>
            <ol>
              <li>
                Change <Key>640</Key> to <Key>650</Key>.
              </li>
              <li>
                Tap at the very end, press Enter, and type <Key>2liter coke</Key> on the new line.
              </li>
            </ol>
            <p>Pies are changed the same way: retype a line, or delete it.</p>
          </>
        ),
        done: () => changed(riveraText()?.value ?? ""),
        auto: () => {
          const box = riveraText();
          if (box) typeInto(box, withChanges(box.value));
        },
        autoLabel: "Type it for me",
      },
      {
        path: board,
        title: "Save it",
        // The button is gray until something has been changed.
        target: () => {
          const save = riveraButton("Save changes");
          return save && !save.disabled ? save : null;
        },
        // The page was loaded again and what was typed is gone: open the order and type the changes back in.
        reveal: () => {
          openRivera();
          window.setTimeout(() => {
            const box = riveraText();
            if (box && !changed(box.value)) typeInto(box, withChanges(box.value));
          }, 600);
        },
        body: (
          <p>
            Tap <b>Save changes</b>. The order moves to the 6:50 block on every screen, and the amount owed is worked out again.
          </p>
        ),
        done: () => riveraOpen() && (shown(".drawer h2")?.textContent ?? "").startsWith("6:50"),
      },
      {
        path: board,
        title: "If they cancel",
        target: () => riveraButton("Cancel this order"),
        setup: needRivera,
        reveal: openRivera,
        body: (
          <>
            <p>
              If a customer cancels, tap <b>Cancel this order</b>. It asks first, so tapping it by accident does no harm. (No need to tap it now.)
            </p>
            <p>
              A canceled order is still kept in the order history. When an online order was paid by card, only an admin can cancel it, and the money
              goes back to the card.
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
        title: "Into the oven, and out",
        target: () => riveraStamps(".stamp.in.on + .stamp.out:not(.on)")[0] ?? riveraStamps(".stamp.in:not(.on)")[0] ?? rivera(),
        avoid: rivera,
        setup: needRivera,
        body: (
          <>
            <p>
              When a pie goes in the oven, tap <b>IN</b> next to it. When it comes out, tap <b>OUT</b>. Try it now on <Who />
              &apos;s pepperoni: <b>IN</b>, then <b>OUT</b>.
            </p>
            <p>Everyone looking at a board, on any device, sees it within a few seconds.</p>
          </>
        ),
        half: () => riveraStamps(".stamp.in.on").length > 0,
        halfText: (
          <>
            It&apos;s in the oven. Now tap <b>OUT</b>.
          </>
        ),
        done: () => riveraStamps(".stamp.out.on").length > 0,
        auto: async () => {
          if (riveraStamps(".stamp.in.on").length === 0) {
            press(riveraStamps(".stamp.in:not(.on)")[0] ?? null);
            await wait(BETWEEN_MS);
          }
          press(riveraStamps(".stamp.in.on + .stamp.out:not(.on)")[0] ?? null);
        },
      },
      {
        path: board,
        title: "Tapped the wrong one?",
        target: () => riveraStamps(".stamp.out.on")[0] ?? rivera(),
        avoid: rivera,
        setup: needRivera,
        body: (
          <p>
            Tap the same button again to undo it. Try it: tap <b>OUT</b> once more, and the pie is back in the oven.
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
            Now finish both pies. The pepperoni is back in the oven, so it only needs <b>OUT</b>. The mushroom pie needs <b>IN</b>, then <b>OUT</b>.
            When every pie is out, the order turns pale so your eye skips it.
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
    id: "pay",
    title: "Pay and hand over",
    about: "Take payment at the counter and mark the order done.",
    steps: [
      {
        path: board,
        title: "They pay at the counter",
        panel: true,
        target: () => (riveraOpen() ? (riveraButton("Mark paid") ?? riveraButton("Mark not paid")) : riveraLine()),
        setup: needRivera,
        body: (
          <>
            <p>
              <Who /> comes in and pays at the register. Tap <b>Edit order</b> on their order, then tap <b>Mark paid</b>. The amount on the board changes
              to PAID.
            </p>
            <p>Online orders are already paid by card, so this is only for phone, table and counter orders.</p>
          </>
        ),
        half: () => riveraOpen() && riveraButton("Mark paid") !== null,
        halfText: (
          <>
            The order is open. Now tap <b>Mark paid</b>.
          </>
        ),
        done: () => riveraButton("Mark not paid") !== null,
        auto: async () => {
          if (!riveraOpen()) {
            openRivera();
            await wait(BETWEEN_MS);
          }
          press(riveraButton("Mark paid"));
        },
      },
      {
        path: board,
        title: "Hand it over",
        panel: true,
        target: () => (riveraOpen() ? riveraButton("Done, handed over") : riveraLine()),
        setup: needRivera,
        body: (
          <>
            <p>
              They have their pies. With the order open, tap <b>Done, handed over</b>.
            </p>
            <p>
              The order then says <b>DONE</b> and turns pale. It stays on the board for the rest of the day, and every order, finished or canceled, is
              kept in the order history.
            </p>
          </>
        ),
        done: () => {
          const order = rivera();
          return order === null ? drawer() === null : withText(".chip", "DONE", order) !== null;
        },
        auto: async () => {
          if (!riveraOpen()) {
            openRivera();
            await wait(BETWEEN_MS);
          }
          press(riveraButton("Done, handed over"));
        },
      },
    ],
  },
  {
    id: "online",
    title: "Online orders",
    about: "What arrives by itself, and how to slow it down when it's busy.",
    steps: [
      {
        path: board,
        title: "Hear them arrive",
        target: () => dayButton("Turn sound on") ?? dayButton("Turn sound off"),
        body: (
          <p>
            Online orders land on the board by themselves. Tap <b>Turn sound on</b> and this device chimes each time one arrives.
          </p>
        ),
        done: () => dayButton("Turn sound off") !== null,
      },
      {
        path: board,
        title: "An online order",
        target: dana,
        setup: needDana,
        body: (
          <>
            <p>The tour just sent this one in, as if a customer had ordered and paid on the website.</p>
            <p>
              <b>OL</b> means it came from the website, and <b>PAID</b> means the card was already charged, so there&apos;s nothing to collect at pickup.
            </p>
            <p>
              The site gave <Web /> this pickup number by itself, in a block that still had room. The customer sees it on their phone and gets it by
              email.
            </p>
          </>
        ),
      },
      {
        path: board,
        title: "Close a pickup time",
        target: () => (once("times") ? shown(".board .online-toggle.closed") : shown(".board .block.after-now .online-toggle:not(.closed)")),
        body: (
          <p>
            Each upcoming block has an <b>Online</b> button. Tap one: it gets crossed out, and online customers can no longer pick that time (staff
            still can). Then tap it again to open it back up.
          </p>
        ),
        half: () => once("times"),
        halfText: (
          <>
            That time is closed online. Tap <b>Online</b> again to open it.
          </>
        ),
        note: () => {
          begin("times");
          return count(".board .online-toggle.closed");
        },
        done: (before) => {
          const closed = count(".board .online-toggle.closed");
          return sawOnce("times", closed > (before as number)) && closed <= (before as number);
        },
        auto: async () => {
          if (!once("times")) {
            press(shown(".board .block.after-now .online-toggle:not(.closed)"));
            await wait(BETWEEN_MS);
          }
          press(shown(".board .online-toggle.closed"));
        },
        tidy: "times",
      },
      {
        path: board,
        title: "Slammed? Pause everything",
        target: () => dayButton("Pause online orders") ?? dayButton("Online orders paused: turn back on"),
        body: (
          <p>
            <b>Pause online orders</b> closes every remaining time today in one tap. The website shows today as fully booked and offers customers your
            next open day. Tap it, then tap it again to turn online ordering back on.
          </p>
        ),
        half: () => once("pause"),
        halfText: (
          <>
            Online ordering is paused, and the button stays red so nobody forgets. Tap it again to turn it back on.
          </>
        ),
        note: () => begin("pause"),
        done: () => sawOnce("pause", dayButton("Online orders paused: turn back on") !== null) && dayButton("Pause online orders") !== null,
        auto: async () => {
          if (!once("pause")) {
            press(dayButton("Pause online orders"));
            await wait(BETWEEN_MS);
          }
          press(dayButton("Online orders paused: turn back on"));
        },
        tidy: "times",
      },
    ],
  },
  {
    id: "views",
    title: "Ways to look at the board",
    about: "Hide what's finished, see more at once, look at another day.",
    steps: [
      {
        path: board,
        title: "Hide what's finished",
        target: () => dayButton("Hide finished"),
        body: (
          <p>
            On a busy night, tap <b>Hide finished</b> to see only what still needs doing. Then tap it again to bring the finished orders back.
          </p>
        ),
        half: () => once("hide"),
        halfText: <>Finished orders are hidden. Tap it again to bring them back.</>,
        note: () => begin("hide"),
        done: () => sawOnce("hide", pressed("Hide finished")) && !pressed("Hide finished"),
        auto: () => tapTwice(() => dayButton("Hide finished"), "hide"),
      },
      {
        path: board,
        title: "Side by side",
        // Columns make no sense on a phone.
        when: () => window.innerWidth >= 700,
        target: () => dayButton("Side by side"),
        body: (
          <p>
            On a wide screen, <b>Side by side</b> lays the blocks out in columns, like sheets pinned along a wall. Tap it, then tap it again for the
            list. Each tablet or computer remembers its own choice, so the kitchen and the counter can differ.
          </p>
        ),
        half: () => once("side"),
        halfText: <>Those are the columns. Tap it again to go back to the list.</>,
        note: () => begin("side"),
        done: () => sawOnce("side", pressed("Side by side")) && !pressed("Side by side"),
        auto: () => tapTwice(() => dayButton("Side by side"), "side"),
      },
      {
        path: board,
        title: "Other days",
        target: () => shown(".daybar"),
        body: (
          <p>
            The arrows beside the date show tomorrow&apos;s orders or yesterday&apos;s. When you&apos;re on another day, a <b>Back to today</b> button
            brings you back. <b>Jump to now</b> scrolls today&apos;s board to the current time.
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
          <>
            <p>
              Everything you can change yourself. Sold-out items save the moment you check them; every other section has its own <b>Save</b> button.
            </p>
            <p>
              Employees can only mark things sold out. Managers can also change pies per block, lead times, opening hours and special days. Only admins
              can change the season, the ordering switches and the online order rules.
            </p>
          </>
        ),
      },
      {
        path: "/staff/settings",
        title: "Sold out today",
        target: mushrooms,
        body: (
          <>
            <p>
              Out of mushrooms? Check the box for <b>Mushrooms</b>. It saves right away, and online customers can no longer add mushrooms to a pie.
              Then uncheck it, as you would when more come in.
            </p>
            <p>Sold-out items stay sold out until someone unchecks them, so clear the list at the end of the night.</p>
          </>
        ),
        half: () => once("mushrooms"),
        halfText: <>Mushrooms are sold out online. Uncheck the box to bring them back.</>,
        note: () => begin("mushrooms"),
        done: () => sawOnce("mushrooms", mushrooms()?.classList.contains("on") === true) && mushrooms() !== null && !mushrooms()!.classList.contains("on"),
        auto: () => tapTwice(mushrooms, "mushrooms"),
        tidy: "mushrooms",
      },
      {
        path: "/staff/settings",
        title: "A lighter Friday",
        target: () => (fridayMost()?.value.trim() === "15" ? shown("#pies .saverow .btn") : fridayMost()),
        avoid: () => shown("#pies"),
        body: (
          <>
            <p>
              <b>Most pies</b> is how many pies the kitchen takes in a five-minute block, for each day of the week.
            </p>
            <p>
              Say you&apos;re short-handed on Fridays for a while. Change Friday&apos;s <b>Most pies</b> from 20 to <Key>15</Key>, then tap <b>Save</b>.
              From then on, the website offers Friday customers a later time once a block has 15 pies.
            </p>
          </>
        ),
        half: () => fridayMost()?.value.trim() === "15" && !piesSaved(),
        halfText: (
          <>
            Now tap <b>Save</b>.
          </>
        ),
        done: () => fridayMost()?.value.trim() === "15" && piesSaved(),
        auto: () => setFriday("15"),
        leaves: "friday",
      },
      {
        path: "/staff/settings",
        title: "Put it back",
        target: () => (fridayMost()?.value.trim() === "20" ? shown("#pies .saverow .btn") : fridayMost()),
        avoid: () => shown("#pies"),
        body: (
          <p>
            Now set Friday back to <Key>20</Key> and tap <b>Save</b> again.
          </p>
        ),
        half: () => fridayMost()?.value.trim() === "20" && !piesSaved(),
        halfText: (
          <>
            Now tap <b>Save</b>.
          </>
        ),
        done: () => fridayMost()?.value.trim() === "20" && piesSaved(),
        auto: () => setFriday("20"),
        restores: "friday",
      },
      {
        path: "/staff/settings",
        title: "The rest of Settings",
        target: () => shown(".page .jump"),
        body: (
          <>
            <p>These buttons jump to each section, and each section explains itself:</p>
            <ul>
              <li>
                <b>Lead times</b>: how soon a pie can be ready
              </li>
              <li>
                <b>Opening hours</b> and <b>Special days</b>: your regular hours, and one-off days such as a private party or the Fourth of July
              </li>
              <li>
                <b>Season</b>, <b>Ordering switches</b> and <b>Online order rules</b>: the closed-for-winter message, turning online, table and counter
                ordering on or off, and how far ahead people can order
              </li>
            </ul>
          </>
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
            The Orders screen lists the whole day with its totals: orders, pies and money. Canceled orders are kept here too. The arrows and the date
            box show any other day.
          </p>
        ),
      },
      {
        path: "/staff/orders",
        title: "Find one",
        target: () => shown<HTMLInputElement>("#orders-q"),
        setup: needDana,
        body: (
          <>
            <p>
              A customer calls about an order. Type their name, phone number, email or order code. Try <Key>
                <WebSurname />
              </Key>, then tap{" "}
              <b>Search</b>.
            </p>
            <p>
              Later, <b>Back to the day</b> leaves the search.
            </p>
          </>
        ),
        done: () => (shown(".daybar .day")?.textContent ?? "").startsWith("Search:") && danaRow() !== null,
        auto: () => {
          typeInto(shown<HTMLInputElement>("#orders-q"), webSurname());
          window.setTimeout(() => press(shown(".orders-search button")), 150);
        },
      },
      {
        path: "/staff/orders",
        title: "Refunds and the record",
        target: () => shown(".drawer .extras") ?? drawer(),
        setup: needDana,
        reveal: () => press(danaRow() ?? shown(".orders-table .linklike")),
        body: (
          <>
            <p>
              The tour opened <Web />
              &apos;s order. (Tap a name in the list to open one yourself.)
            </p>
            <p>Here an admin can send money back to the customer&apos;s card: all of it, or part, such as one pie that was wrong.</p>
            <p>
              Below that is <b>What happened to this order</b>: who changed what, and when. On the practice site those times show today&apos;s real
              date, not the pretend Friday.
            </p>
          </>
        ),
      },
    ],
  },
  {
    id: "office",
    title: "The office screens",
    about: "Emails, reports, logins and what each role sees.",
    steps: [
      {
        path: "/staff/emails",
        title: "Emails",
        target: () => shown(".page .card"),
        body: (
          <p>
            Every email the site sends a customer is kept here: confirmations, cancellations, password links. If a customer says they never got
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
            Sales for today, the last week or month, or any dates you choose: orders, pies, money, tips, the rush by hour and what sold the most.
          </p>
        ),
      },
      {
        path: "/staff/logins",
        title: "Logins",
        target: () => shown(".logins-table") ?? shown(".page .card"),
        body: (
          <>
            <p>On the real site everyone has their own login, and each one is an employee, a manager or an admin.</p>
            <p>Add someone here and the site gives you a temporary password to give them. Turn a login off when someone leaves.</p>
          </>
        ),
      },
      {
        path: "/staff/logins",
        title: "See what an employee sees",
        target: () => roleList(),
        body: (
          <p>
            The <b>View as</b> list at the top right lets an admin see the site the way a manager or an employee does. Choose <b>Employee</b>, look
            at the top row, then choose <b>Admin</b> to come back.
          </p>
        ),
        half: () => once("employee"),
        halfText: (
          <>
            An employee has the Order board, Orders, Emails and Settings (where they can only mark things sold out). Reports, Table codes and Logins
            are gone. Choose <b>Admin</b> to come back.
          </>
        ),
        note: () => begin("employee"),
        done: () => sawOnce("employee", roleList()?.value === "employee") && roleList()?.value === "admin",
        auto: async () => {
          if (!once("employee")) {
            choose(roleList(), "employee");
            // Long enough to see the top row change.
            await wait(BETWEEN_MS * 2);
          }
          choose(roleList(), "admin");
        },
        tidy: "employee",
      },
      {
        path: "/staff/practice",
        title: "Practice nights",
        target: () => shown(".page .card"),
        body: (
          <p>
            This screen is only on the practice site. Start a busy Friday, let the pretend kitchen run or do it all yourself, speed up the clock, and
            clear the pretend orders when you&apos;re done.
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
                Open the customer order page
              </a>
            </p>
            <p>It opens in a new tab. Build a pie, choose a pickup time today, and at checkout pay with the practice card:</p>
            <ul>
              <li>
                card number <Key>4111 1111 1111 1111</Key>
              </li>
              <li>
                expiration date: any future month and year, such as <Key>12/29</Key>
              </li>
              <li>
                security code <Key>111</Key>, and any five-digit ZIP code
              </li>
            </ul>
            <p>
              Then come back to this tab, and the tour will show you your order on the board. Short on time? Tap <b>Order one for me</b> and the tour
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

/**
 * The practice night. On the practice site this fills the board with made-up
 * orders and keeps a pretend evening moving: new orders arrive, pies go in
 * and come out of the oven, customers collect. It never runs on the live
 * site, because it only does anything when `practice_clock.enabled` is true.
 *
 * There is no background process. The night moves forward whenever someone
 * looks: every time a board asks for news, `simulate` plays out the pretend
 * minutes that have passed since it last ran.
 */

import { randomUUID } from "node:crypto";
import { pieCount, type OrderItem } from "@/lib/order";
import { assignPickupTime, inPersonTime, type BoardEntry, type OrderKind } from "@/lib/pickup-times";
import { hoursOn, pickupWindow, timingFor, type Settings } from "@/lib/settings";
import { parseOrder } from "@/lib/shorthand";
import { RESTAURANT_TIME_ZONE } from "@/lib/time";
import { now as clockNow, setPretendTime } from "./clock";
import type { Db, Sql, Tx } from "./db";
import { confirmationEmail, saveEmail } from "./emails";
import { boardLines, closedBlocksOn, lockService, logActivity, TABLES } from "./orders";
import { hashToken, newCode } from "./passwords";
import { getSettings, updateSettings } from "./settings";

export type Scenario = "busy" | "steady" | "quiet";

export interface SimState {
  scenario: Scenario;
  /** New made-up orders keep arriving. */
  autoOrders: boolean;
  /** A pretend kitchen stamps pies IN and OUT and hands orders over. */
  autoKitchen: boolean;
  /** The pretend day and the last minute of it that was played out. */
  date: string;
  minute: number;
  seed: number;
}

const scenarioRate: Record<Scenario, number> = { busy: 1, steady: 0.55, quiet: 0.2 };

/** Orders per minute on a busy Friday, by time of day. */
function busyRate(minute: number): number {
  const hour = minute / 60;
  if (hour < 13.5) return 0.35;
  if (hour < 16) return 0.15;
  if (hour < 17) return 0.6;
  if (hour < 19.5) return 1.3;
  if (hour < 20.5) return 0.7;
  return 0.25;
}

const PIES = [
  "P", "P", "P", "P", "P", "P pep", "P pep", "P pep", "P ½ pep", "P ½ pep ½ sge", "P mush", "P xch wd", "P sge on", "P ½ mush on",
  "Mp", "Mp", "Mp pep", "Mp ga", "Mp tc wd", "P ws", "P bw", "P rg", "P gn", "P white yy", "P ½ bw", "P mm", "Gf pep", "P pep lite wd",
  "P ½ pep cut in 10", "Mp ws no mush", "P oc", "P sb", "P wc", "Gf", "P pep mush", "P ½ on ½ gp", "P mb", "Mp white yn",
];
const EXTRAS = ["Salad", "Salad", "2 Salads", "2liter coke", "2liter sprite", "Water", "Dressing"];
/** The surnames the practice night gives its customers. The tour's own customers (`casts`) must not be among them. */
export const LAST_NAMES = [
  "Smith", "Jones", "Kelly", "Murphy", "Rossi", "Carter", "Bennett", "Walsh", "Diaz", "Cohen", "Reilly", "Marino", "Foster", "Hayes",
  "Quinn", "Brady", "Lopez", "Shaw", "Burke", "Nolan", "Price", "Doyle", "Gallagher", "Ricci", "Keller", "Novak", "Parker", "Sullivan",
  "McBride", "Esposito", "Hoffman", "Turner", "Byrne", "Santoro", "Weber", "Flynn",
];
const FIRST_NAMES = ["Pat", "Chris", "Sam", "Alex", "Jamie", "Morgan", "Taylor", "Casey", "Jordan", "Robin", "Drew", "Lee"];

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Generated {
  id: string;
  kind: OrderKind;
  source: "online" | "staff";
  time: number;
  name: string | null;
  phone: string | null;
  table: string | null;
  toGo: boolean;
  paid: boolean;
  method: "practice" | "register" | null;
  items: OrderItem[];
  rawText: string | null;
  /** The minute the order was placed. */
  placed: number;
}

/**
 * Makes up the orders placed between two minutes of the day. `entries` is the
 * board so far and is added to, so pickup times follow the real rules.
 */
function arrivals(
  state: SimState,
  from: number,
  to: number,
  entries: BoardEntry[],
  busyTables: Map<string, number>,
  settings: Settings,
  closedBlocks: number[],
): Generated[] {
  const hours = hoursOn(settings, state.date);
  const window = pickupWindow(settings, state.date);
  if (!hours || !window) return [];
  const timing = timingFor(settings, state.date);
  const next = random(state.seed);
  const pick = <T,>(list: T[]) => list[Math.floor(next() * list.length)];
  const orders: Generated[] = [];

  for (let minute = Math.max(from, hours.open - 20); minute < to; minute++) {
    if (minute >= hours.close) break;
    let expected = busyRate(minute) * scenarioRate[state.scenario];
    while (expected > 0) {
      if (next() < Math.min(expected, 1)) {
        const roll = next();
        const pieTotal = roll < 0.35 ? 1 : roll < 0.7 ? 2 : roll < 0.85 ? 3 : roll < 0.93 ? 4 : roll < 0.97 ? 5 : 6;
        const lines = Array.from({ length: pieTotal }, () => pick(PIES));
        if (next() < 0.22) lines.push(pick(EXTRAS));
        const items = parseOrder(lines.join("\n")).items;
        const pies = pieCount(items);
        const type = next();
        const beforeOpen = minute < hours.open;

        if (type < 0.7 || beforeOpen) {
          // A pickup order: by phone (typed by staff) or online.
          const isOnline = next() < 0.4 || beforeOpen;
          const wanted = Math.max(minute + 15 + Math.floor(next() * (isOnline ? 75 : 40)), window.firstBlock);
          const block = Math.min(Math.floor(wanted / 5) * 5, window.lastBlock);
          const assigned = isOnline && !settings.onlineOrdering ? null : assignPickupTime(block, { now: minute, pies, entries, settings: timing,
            closedBlocks: isOnline ? closedBlocks : [], ...window, lastMinute: hours.close - 1 });
          if (assigned) {
            const last = pick(LAST_NAMES);
            entries.push({ time: assigned.time, pies, kind: "pickup" });
            orders.push({
              id: randomUUID(),
              kind: "pickup",
              source: isOnline ? "online" : "staff",
              time: assigned.time,
              name: isOnline ? `${pick(FIRST_NAMES)} ${last}` : last,
              phone: isOnline ? `(609) 555-01${String(Math.floor(next() * 100)).padStart(2, "0")}` : null,
              table: null,
              toGo: false,
              paid: isOnline,
              method: isOnline ? "practice" : null,
              items,
              rawText: null,
              placed: minute,
            });
          }
        } else if (inPersonTime(minute, timing) >= hours.close) {
          // No longer enough time for an in-person order.
        } else if (type < 0.9) {
          // A table. Tables stay busy for about forty minutes.
          const free = TABLES.filter((table) => (busyTables.get(table) ?? -1) <= minute);
          if (free.length > 0) {
            const table = pick(free);
            busyTables.set(table, minute + 40);
            const time = inPersonTime(minute, timing);
            entries.push({ time, pies, kind: "dineIn" });
            orders.push({ id: randomUUID(), kind: "dineIn", source: "staff", time, name: null, phone: null, table, toGo: false, paid: false, method: null, items, rawText: null, placed: minute });
          }
        } else {
          const time = inPersonTime(minute, timing);
          entries.push({ time, pies, kind: "walkIn" });
          orders.push({ id: randomUUID(), kind: "walkIn", source: "staff", time, name: null, phone: null, table: "counter", toGo: true, paid: true, method: "register", items, rawText: null, placed: minute });
        }
      }
      expected -= 1;
    }
  }
  state.seed = Math.floor(next() * 4294967296);
  return orders;
}

async function insertGenerated(sql: Db, date: string, orders: Generated[]): Promise<void> {
  for (let start = 0; start < orders.length; start += 100) {
    const chunk = orders.slice(start, start + 100);
    const orderRows = chunk.map((order) => {
      const lines = boardLines(order.items);
      const subtotal = lines.reduce((sum, line) => sum + line.price, 0);
      return {
        id: order.id,
        code: newCode(8),
        service_date: date,
        kind: order.kind,
        source: order.source,
        time_min: Math.min(order.time, 1439),
        name: order.name,
        phone: order.phone,
        table_code: order.table,
        to_go: order.toGo,
        status: "open",
        paid: order.paid,
        payment_method: order.method,
        subtotal_cents: subtotal,
        total_cents: subtotal,
        square_payment_id: order.method === "practice" ? `practice-sim-${order.id}` : null,
        note: "practice",
      };
    });
    const itemRows = chunk.flatMap((order) =>
      boardLines(order.items).map((line, position) => ({
        order_id: order.id,
        position,
        item: line.item,
        text: line.text,
        pies: line.pies,
        price_cents: line.price,
        unsure: line.unsure,
      })),
    );
    await sql`insert into orders ${sql(orderRows)}`;
    if (itemRows.length > 0) {
      await sql`
        insert into order_items (order_id, position, item, text, pies, price_cents, unsure)
        select r.order_id::uuid, r.position, r.item, r.text, r.pies, r.price_cents, r.unsure
        from jsonb_to_recordset(${sql.json(itemRows as never)})
          as r(order_id text, position int, item jsonb, text text, pies int, price_cents int, unsure boolean)`;
    }
  }
}

/**
 * The pretend kitchen, brought up to `minute`. Pies go in the oven 8 to 11
 * minutes before their order's time, bake for 6 to 8, and the order is
 * handed over a few minutes after its time.
 */
async function runKitchen(sql: Db, date: string, minute: number, instant: Date): Promise<void> {
  const at = (minutes: ReturnType<Db>) =>
    sql`((o.service_date::timestamp + make_interval(mins => ${minutes})) at time zone ${RESTAURANT_TIME_ZONE})`;
  const lead = sql`(8 + abs(hashtext(i.id::text)) % 4)`;
  const bake = sql`(6 + abs(hashtext(i.id::text || 'b')) % 3)`;
  await sql`
    update order_items i
    set stage = case when o.time_min - ${lead} + ${bake} <= ${minute} then 'out' else 'in' end,
        in_at = ${at(sql`o.time_min - ${lead}`)},
        out_at = case when o.time_min - ${lead} + ${bake} <= ${minute} then ${at(sql`o.time_min - ${lead} + ${bake}`)} end
    from orders o
    where o.id = i.order_id and o.service_date = ${date} and o.status = 'open' and i.pies > 0 and i.stage = 'waiting'
      and o.time_min - ${lead} <= ${minute}`;
  await sql`
    update order_items i
    set stage = 'out', out_at = i.in_at + make_interval(mins => ${bake})
    from orders o
    where o.id = i.order_id and o.service_date = ${date} and o.status = 'open' and i.stage = 'in'
      and i.in_at + make_interval(mins => ${bake}) <= ${instant}`;
  await sql`
    update orders o
    set status = 'done', done_at = ${instant}, paid = true, payment_method = coalesce(o.payment_method, 'register')
    where o.service_date = ${date} and o.status = 'open'
      and o.time_min + 2 + abs(hashtext(o.id::text)) % 6 <= ${minute}
      and not exists (select 1 from order_items i where i.order_id = o.id and i.pies > 0 and i.stage <> 'out')`;
}

async function boardSoFar(sql: Db, date: string): Promise<{ entries: BoardEntry[]; busyTables: Map<string, number> }> {
  const rows = await sql<{ time_min: number; kind: OrderKind; pies: number; table_code: string | null }[]>`
    select o.time_min, o.kind, o.table_code, coalesce(sum(i.pies), 0)::int as pies
    from orders o left join order_items i on i.order_id = o.id
    where o.service_date = ${date} and o.status in ('open', 'done', 'pending') group by o.id`;
  const busyTables = new Map<string, number>();
  for (const row of rows) {
    if (row.kind === "dineIn" && row.table_code) busyTables.set(row.table_code, Math.max(busyTables.get(row.table_code) ?? 0, row.time_min + 30));
  }
  return { entries: rows.map((row) => ({ time: row.time_min, kind: row.kind, pies: row.pies })), busyTables };
}

async function playOut(sql: Db, state: SimState, to: number, instant: Date, settings: Settings): Promise<void> {
  if (state.autoOrders && to > state.minute) {
    await sql`insert into day_state (service_date) values (${state.date}) on conflict do nothing`;
    await sql`select 1 from day_state where service_date = ${state.date} for update`;
    const { entries, busyTables } = await boardSoFar(sql, state.date);
    const orders = arrivals(state, state.minute, to, entries, busyTables, settings, await closedBlocksOn(sql, state.date));
    await insertGenerated(sql, state.date, orders);
  }
  if (state.autoKitchen) await runKitchen(sql, state.date, to, instant);
  state.minute = to;
}

/** Plays out the pretend minutes since the last look. Cheap when nothing is due. */
export async function simulate(sql: Sql): Promise<void> {
  const [clock] = await sql<{ enabled: boolean; sim: SimState | null }[]>`select enabled, sim from practice_clock`;
  if (!clock?.enabled || !clock.sim) return;
  const current = await clockNow(sql);
  if (!current.pretend) return;
  if (clock.sim.date === current.date && clock.sim.minute >= current.minutes) return;

  await sql.begin(async (tx: Tx) => {
    // Only one request plays the night forward; the others carry on.
    const [locked] = await tx<{ sim: SimState | null }[]>`select sim from practice_clock where enabled for update skip locked`;
    const state = locked?.sim;
    if (!state) return;
    const current = await clockNow(tx);
    if (!current.pretend) return;
    if (state.date !== current.date || state.minute > current.minutes) {
      // The clock was moved to another day or backwards: start from here.
      state.date = current.date;
      state.minute = current.minutes;
    } else if (state.minute < current.minutes) {
      await playOut(tx, state, current.minutes, current.instant, await getSettings(tx));
    }
    await tx`update practice_clock set sim = ${tx.json(state as never)}`;
  });
}

export interface StartInput {
  scenario: Scenario;
  /** The pretend day and time to open the board at. */
  date: string;
  minutes: number;
  autoKitchen?: boolean;
  autoOrders?: boolean;
  speed?: number;
}

/**
 * Starts a practice night: clears that day's board, opens the restaurant on
 * the practice site, makes up the evening so far, and starts the clock.
 */
export async function startPracticeNight(sql: Sql, input: StartInput): Promise<void> {
  const [clock] = await sql<{ enabled: boolean }[]>`select enabled from practice_clock`;
  if (!clock?.enabled) return;
  let settings = await getSettings(sql);
  if (!hoursOn(settings, input.date)) {
    // Practice nights need the restaurant open, whatever the real season is.
    settings = await updateSettings(sql, { season: { ...settings.season, closed: false, opensOn: undefined, closesOn: undefined } });
  }
  await setPretendTime(sql, input.date, input.minutes, true, input.speed ?? 1);
  const current = await clockNow(sql);
  const hours = hoursOn(settings, input.date);
  const state: SimState = {
    scenario: input.scenario,
    autoOrders: true,
    autoKitchen: true,
    date: input.date,
    minute: (hours?.open ?? input.minutes) - 20,
    seed: Math.floor(Math.random() * 4294967296),
  };
  await sql.begin(async (tx: Tx) => {
    await tx`delete from orders where service_date = ${input.date}`;
    await tx`delete from closed_blocks where service_date = ${input.date}`;
    await playOut(tx, state, input.minutes, current.instant, settings);
    state.autoOrders = input.autoOrders ?? true;
    state.autoKitchen = input.autoKitchen ?? true;
    await tx`update practice_clock set sim = ${tx.json(state as never)}`;
  });
}

/**
 * Practice site only: one made-up online order arrives now, paid, for about
 * twenty minutes' time. The tour uses it to show what an online order looks
 * like on the board. Returns false when there is no room left today.
 */
export async function sendPracticeOnlineOrder(sql: Sql, origin = "", name = "Dana Whitman"): Promise<boolean> {
  return sql.begin(async tx => {
    const seen = await clockNow(tx);
    if (!seen.practice) return false;
    const { current, settings } = await lockService(tx, seen.date);
    if (!current.practice || current.date !== seen.date || !settings.onlineOrdering) return false;
    return insertPracticePickup(tx, origin, name, current, settings);
  });
}

async function insertPracticePickup(sql: Tx, origin: string, name: string, current: Awaited<ReturnType<typeof clockNow>>, settings: Settings) {
  const window = pickupWindow(settings, current.date);
  if (!window) return false;
  const items = parseOrder("P pep\nP ½ mush on").items;
  const pies = pieCount(items);
  const { entries } = await boardSoFar(sql, current.date);
  const block = Math.min(Math.max(Math.floor((current.minutes + 20) / 5) * 5, window.firstBlock), window.lastBlock);
  const assigned = assignPickupTime(block, {
    now: current.minutes,
    pies,
    entries,
    settings: timingFor(settings, current.date),
    closedBlocks: await closedBlocksOn(sql, current.date),
    ...window, lastMinute: hoursOn(settings, current.date)!.close - 1,
  });
  if (!assigned) return false;
  const id = randomUUID();
  await insertGenerated(sql, current.date, [
    {
      id,
      kind: "pickup",
      source: "online",
      time: assigned.time,
      name,
      phone: "(609) 555-0142",
      table: null,
      toGo: false,
      paid: true,
      method: "practice",
      items,
      rawText: null,
      placed: current.minutes,
    },
  ]);
  // Like a real online order it has an email address, a private link, a confirmation email and a line in its record,
  // so the Emails screen and the order's history have something to show.
  const email = `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
  const token = newCode(24);
  const [row] = await sql<{ code: string; total_cents: number }[]>`
    update orders set email = ${email}, manage_token_hash = ${hashToken(token)} where id = ${id} returning code, total_cents`;
  const message = confirmationEmail(
    {
      id,
      code: row.code,
      date: current.date,
      time: assigned.time,
      name,
      email,
      items,
      subtotal: row.total_cents,
      tip: 0,
      total: row.total_cents,
      kind: "pickup",
      manageUrl: `${origin}/order/${row.code}#k=${token}`,
    },
    settings.cancelCutoffMinutes,
  );
  await saveEmail(sql, { to: email, ...message, orderId: id });
  await logActivity(sql, `customer ${name}`, "placed an online order", id);
  return true;
}

/** Changes what the practice night does by itself. */
export async function updatePracticeNight(sql: Db, changes: Partial<Pick<SimState, "autoOrders" | "autoKitchen" | "scenario">>): Promise<void> {
  const [clock] = await sql<{ sim: SimState | null }[]>`select sim from practice_clock where enabled`;
  if (!clock?.sim) return;
  const state = { ...clock.sim };
  if (changes.autoOrders !== undefined) state.autoOrders = Boolean(changes.autoOrders);
  if (changes.autoKitchen !== undefined) state.autoKitchen = Boolean(changes.autoKitchen);
  if (changes.scenario && changes.scenario in scenarioRate) state.scenario = changes.scenario;
  await sql`update practice_clock set sim = ${sql.json(state as never)}`;
}

/** Stops making things up. Orders already on the board stay. */
export async function stopPracticeNight(sql: Db): Promise<void> {
  await sql`update practice_clock set sim = null where enabled`;
}

/** Wipes every order, email and log entry on the practice site. */
export async function resetPractice(sql: Sql): Promise<void> {
  const [clock] = await sql<{ enabled: boolean }[]>`select enabled from practice_clock`;
  if (!clock?.enabled) return;
  await sql.begin(async (tx: Tx) => {
    await tx`delete from orders`;
    await tx`delete from closed_blocks`;
    await tx`delete from day_state`;
    await tx`delete from emails`;
    await tx`delete from activity`;
    await tx`update practice_clock set sim = null, pretend_time = null, set_at = null, running = true, speed = 1`;
  });
}

export async function practiceState(sql: Db): Promise<{ practice: boolean; sim: SimState | null }> {
  const [clock] = await sql<{ enabled: boolean; sim: SimState | null }[]>`select enabled, sim from practice_clock`;
  return { practice: Boolean(clock?.enabled), sim: clock?.sim ?? null };
}

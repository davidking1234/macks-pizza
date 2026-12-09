/**
 * Saving and changing orders. Every screen goes through these functions, so
 * the rules (pickup times, block limits, who may cancel) live in one place.
 */

import { type BoardDay, type BoardItem, type BoardOrder, type OrderStatus, type PaymentMethod } from "@/lib/board";
import { describeItem } from "@/lib/describe";
import { checkItems, OrderProblem, type OrderingMode } from "@/lib/order-check";
import { pieCount, type OrderItem, type PieStage } from "@/lib/order";
import {
  assignPickupTime,
  availablePickupBlocks,
  blockStart,
  formatTime,
  type BoardEntry,
  type OrderKind,
  type PickupRequest,
} from "@/lib/pickup-times";
import { priceItem } from "@/lib/pricing";
import { hoursOn, pickupWindow, timingFor, type Settings } from "@/lib/settings";
import { parseOrder, toShorthand } from "@/lib/shorthand";
import { TABLES } from "@/lib/tables";
import { addDays, daysBetween, isDay, restaurantTime } from "@/lib/time";
import { cleanEmail, cleanName, cleanPhone } from "./auth";
import { now as clockNow, type Now } from "./clock";
import type { Db, Sql, Tx } from "./db";
import { cancelledEmail, confirmationEmail, saveEmail, type EmailOrder } from "./emails";
import { ApiError, bad } from "./errors";
import { hashToken, newCode } from "./passwords";
import { charge, findPayment, PaymentUnknown, paymentMode, refund, SquareUnreachable, type ChargeLine, type ChargeResult } from "./payments";
import { getSettings } from "./settings";
import { COUNTER, scanAgain, tableKeyRight } from "./table-keys";

export { TABLES };

/** An online order holds its time this long while the card is charged. */
const HOLD_MINUTES = 10;
/** A hold whose charge got no clear answer is looked into after this long. */
const SETTLE_MINUTES = 15;

// Reading

interface OrderRow {
  id: string;
  code: string;
  service_date: string;
  kind: OrderKind;
  source: "online" | "staff";
  time_min: number;
  name: string | null;
  phone: string | null;
  email: string | null;
  table_code: string | null;
  to_go: boolean;
  status: OrderStatus;
  paid: boolean;
  payment_method: PaymentMethod | null;
  subtotal_cents: number;
  tip_cents: number;
  total_cents: number;
  amount_typed_cents: number | null;
  price_unsure: boolean;
  raw_text: string | null;
  note: string | null;
  customer_id: string | null;
  square_payment_id: string | null;
  refunded_cents: number;
  manage_token_hash: string | null;
  created_at: Date;
}

interface ItemRow {
  id: string;
  order_id: string;
  item: OrderItem;
  text: string;
  pies: number;
  price_cents: number;
  unsure: boolean;
  stage: PieStage;
  in_at: Date | null;
  out_at: Date | null;
}

function boardItem(row: ItemRow): BoardItem {
  return {
    id: row.id,
    text: row.text,
    pies: row.pies,
    price: row.price_cents,
    unsure: row.unsure,
    stage: row.stage,
    inAt: row.in_at ? restaurantTime(row.in_at).minutes : undefined,
    outAt: row.out_at ? restaurantTime(row.out_at).minutes : undefined,
    item: row.item,
  };
}

function boardOrder(row: OrderRow, items: ItemRow[]): BoardOrder {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    source: row.source,
    time: row.time_min,
    name: row.name ?? undefined,
    phone: row.phone ?? undefined,
    table: row.table_code ?? undefined,
    toGo: row.to_go,
    status: row.status,
    paid: row.paid,
    paymentMethod: row.payment_method ?? undefined,
    total: row.total_cents,
    tip: row.tip_cents,
    refunded: row.refunded_cents,
    priceUnsure: row.price_unsure,
    note: row.note ?? undefined,
    rawText: row.raw_text ?? undefined,
    items: items.map(boardItem),
    createdAt: Math.floor(row.created_at.getTime() / 1000),
  };
}

const orderColumns = (sql: Db) => sql`
  o.id, o.code, o.service_date::text as service_date, o.kind, o.source, o.time_min, o.name, o.phone, o.email,
  o.table_code, o.to_go, o.status, o.paid, o.payment_method, o.subtotal_cents, o.tip_cents, o.total_cents,
  o.amount_typed_cents, o.price_unsure, o.raw_text, o.note, o.customer_id, o.square_payment_id, o.refunded_cents,
  o.manage_token_hash, o.created_at`;

async function itemsFor(sql: Db, orderIds: string[]): Promise<Map<string, ItemRow[]>> {
  const map = new Map<string, ItemRow[]>();
  if (orderIds.length === 0) return map;
  const rows = await sql<ItemRow[]>`
    select id, order_id, item, text, pies, price_cents, unsure, stage, in_at, out_at
    from order_items where order_id in ${sql(orderIds)} order by order_id, position`;
  for (const row of rows) {
    const list = map.get(row.order_id);
    if (list) list.push(row);
    else map.set(row.order_id, [row]);
  }
  return map;
}

async function ordersWhere(sql: Db, where: ReturnType<Db>): Promise<{ row: OrderRow; order: BoardOrder }[]> {
  const rows = await sql<OrderRow[]>`select ${orderColumns(sql)} from orders o where ${where}`;
  const items = await itemsFor(sql, rows.map((row) => row.id));
  return rows.map((row) => ({ row, order: boardOrder(row, items.get(row.id) ?? []) }));
}

async function findOrder(sql: Db, id: string): Promise<{ row: OrderRow; order: BoardOrder }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, "That order could not be found.");
  const [found] = await ordersWhere(sql, sql`o.id = ${id}`);
  if (!found) throw new ApiError(404, "That order could not be found.");
  return found;
}

export async function dayVersion(sql: Db, date: string): Promise<number> {
  const [row] = await sql<{ version: string }[]>`select version from day_state where service_date = ${date}`;
  return row ? Number(row.version) : 0;
}

export async function closedBlocksOn(sql: Db, date: string): Promise<number[]> {
  const rows = await sql<{ block_min: number }[]>`
    select block_min from closed_blocks where service_date = ${date} order by block_min`;
  return rows.map((row) => row.block_min);
}

/** Everything the order board needs for one day. */
export async function loadDay(sql: Db, date: string, current?: Now, settings?: Settings): Promise<BoardDay> {
  const at = current ?? (await clockNow(sql));
  const config = settings ?? (await getSettings(sql));
  // Read the version first: if something changes while we read, the board
  // sees an older number and simply asks again.
  const version = await dayVersion(sql, date);
  const found = await ordersWhere(sql, sql`o.service_date = ${date} and o.status <> 'pending' order by o.time_min, o.created_at`);
  const timing = timingFor(config, date);
  return {
    date,
    version,
    now: { date: at.date, minutes: at.minutes, pretend: at.pretend },
    practice: at.practice,
    window: pickupWindow(config, date),
    limits: { max: timing.maxPiesPerBlock, min: timing.minPiesPerBlock },
    closedBlocks: await closedBlocksOn(sql, date),
    onlineOrdering: config.onlineOrdering,
    orders: found.map((entry) => entry.order),
  };
}

// Shared pieces

interface NewItem {
  item: OrderItem;
  text: string;
  pies: number;
  price: number;
  unsure: boolean;
}

/** One board line per pie, so each can be stamped IN and OUT by itself. */
export function boardLines(items: OrderItem[]): NewItem[] {
  const lines: NewItem[] = [];
  for (const item of items) {
    const singles: OrderItem[] =
      item.type === "pie" && item.quantity > 1 ? Array.from({ length: item.quantity }, () => ({ ...item, quantity: 1 })) : [item];
    for (const single of singles) {
      const price = priceItem(single);
      lines.push({
        item: single,
        text: toShorthand(single),
        pies: single.type === "pie" ? single.quantity : 0,
        price: price.amount,
        unsure: price.unsure,
      });
    }
  }
  return lines;
}

async function insertItems(sql: Db, orderId: string, lines: NewItem[]): Promise<void> {
  let position = 0;
  for (const line of lines) {
    await sql`
      insert into order_items (order_id, position, item, text, pies, price_cents, unsure)
      values (${orderId}, ${position++}, ${sql.json(line.item as never)}, ${line.text}, ${line.pies}, ${line.price}, ${line.unsure})`;
  }
}

async function newOrderCode(sql: Db): Promise<string> {
  for (;;) {
    const code = newCode(8);
    const [taken] = await sql`select 1 from orders where code = ${code}`;
    if (!taken) return code;
  }
}

export async function logActivity(sql: Db, actor: string, action: string, orderId?: string, detail?: unknown): Promise<void> {
  await sql`
    insert into activity (actor, action, order_id, detail)
    values (${actor}, ${action}, ${orderId ?? null}, ${detail === undefined ? null : sql.json(detail as never)})`;
}

/** What the timing rules need to know about a day's board. */
async function boardEntries(sql: Db, date: string): Promise<BoardEntry[]> {
  const rows = await sql<{ time_min: number; kind: OrderKind; pies: number }[]>`
    select o.time_min, o.kind, coalesce(sum(i.pies), 0)::int as pies
    from orders o left join order_items i on i.order_id = o.id
    where o.service_date = ${date}
      and (o.status in ('open', 'done') or (o.status = 'pending' and o.created_at > now() - make_interval(mins => ${HOLD_MINUTES})))
    group by o.id`;
  return rows.map((row) => ({ time: row.time_min, kind: row.kind, pies: row.pies }));
}

async function pickupRequest(sql: Db, date: string, pies: number, current: Now, settings: Settings): Promise<PickupRequest | null> {
  const window = pickupWindow(settings, date);
  if (!window) return null;
  return {
    // On a later day nothing is too soon.
    now: date === current.date ? current.minutes : window.firstBlock - 24 * 60,
    pies,
    entries: await boardEntries(sql, date),
    settings: timingFor(settings, date),
    closedBlocks: await closedBlocksOn(sql, date),
    lastBlock: window.lastBlock,
  };
}

function problem(error: unknown): never {
  if (error instanceof OrderProblem) throw bad(error.message);
  throw error;
}

function checked(items: unknown, mode: OrderingMode, settings: Settings): OrderItem[] {
  try {
    return checkItems(items, mode, settings);
  } catch (error) {
    problem(error);
  }
}

// Online pickup ordering

export interface PickupDay {
  date: string;
  /** Block start times the customer can choose. */
  blocks: number[];
  /** Why there are none: "closed", "full" or "over" (too late today). */
  reason?: "closed" | "full" | "over";
}

/** The days and times an online order of this many pies could be collected. */
export async function pickupDays(sql: Db, pies: number): Promise<{ open: boolean; message?: string; days: PickupDay[] }> {
  const settings = await getSettings(sql);
  const current = await clockNow(sql);
  if (!settings.onlineOrdering) {
    return { open: false, message: "Online ordering is switched off right now. Please call us to order.", days: [] };
  }
  const days: PickupDay[] = [];
  for (let offset = 0; offset <= settings.preorderDays; offset++) {
    const date = addDays(current.date, offset);
    const request = await pickupRequest(sql, date, Math.max(pies, 1), current, settings);
    if (!request) {
      days.push({ date, blocks: [], reason: "closed" });
      continue;
    }
    const blocks = availablePickupBlocks(request).filter((block) => block >= pickupWindow(settings, date)!.firstBlock);
    const over = offset === 0 && current.minutes + settings.pickupLeadMinutes > request.lastBlock + 4;
    days.push({ date, blocks, reason: blocks.length > 0 ? undefined : over ? "over" : "full" });
  }
  if (days.every((day) => day.reason === "closed")) {
    return { open: false, message: settings.season.closed ? settings.season.banner : "We are closed for the next few days.", days };
  }
  return { open: true, days };
}

export interface OnlineOrderInput {
  items: unknown;
  date: unknown;
  block: unknown;
  name: unknown;
  phone: unknown;
  email: unknown;
  tipCents: unknown;
  /** From the card form. */
  sourceId: unknown;
  /** Made once by the checkout page, so a double tap cannot order twice. */
  idempotencyKey: unknown;
  customerId?: string;
  /** Where the site is, for the link in the email: "https://mackspizza.com". */
  origin: string;
}

export interface PlacedOrder {
  code: string;
  /** Lets a guest open and cancel the order from the link. */
  token: string;
  time: number;
  date: string;
  movedToLaterBlock: boolean;
}

function tipAmount(value: unknown, subtotal: number): number {
  const tip = Number(value ?? 0);
  if (!Number.isInteger(tip) || tip < 0) throw bad("That tip amount does not look right.");
  if (tip > Math.max(subtotal, 10_000)) throw bad("That tip is more than the order. Please check it.");
  return tip;
}

function chargeLines(items: OrderItem[]): ChargeLine[] {
  return items.map((item) => ({ name: describeItem(item), quantity: item.quantity, amountCents: priceItem(item).amount }));
}

function idempotencyKey(value: unknown): string {
  const key = String(value ?? "");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(key)) throw bad("The request could not be read. Please refresh the page and try again.");
  return key;
}

/**
 * The checkout page makes one long random key per order. Only the customer's
 * browser knows it, so it is never stored: a hash of it marks the order (to
 * spot the same request arriving twice), and the secret in the customer's
 * order link is made from it, so a repeated request gets the same link.
 */
const storedKey = (key: string) => hashToken(`checkout:${key}`);
const manageToken = (key: string) => hashToken(`manage:${key}`);

interface EarlierOrder {
  id: string;
  code: string;
  status: OrderStatus;
  kind: OrderKind;
  service_date: string;
  time_min: number;
  subtotal_cents: number;
  tip_cents: number;
  charge_started_at: Date | null;
}

async function earlierOrder(sql: Db, stored: string): Promise<EarlierOrder | undefined> {
  const [row] = await sql<EarlierOrder[]>`
    select id, code, status, kind, service_date::text as service_date, time_min, subtotal_cents, tip_cents, charge_started_at
    from orders where idempotency_key = ${stored}`;
  return row;
}

interface Held {
  id: string;
  code: string;
  time: number;
  movedToLaterBlock: boolean;
  /** Set when an earlier try at charging this order was started. */
  earlierTryAt?: Date;
}

/**
 * What to do when an order with this checkout key is already there. An order
 * that is in is simply answered again. One still on hold is picked up where
 * it was left, as long as it is the same order.
 */
async function resume(
  sql: Db,
  earlier: EarlierOrder | undefined,
  token: string,
  same: { kind: OrderKind; date: string; subtotal: number; tip: number },
): Promise<{ placed?: PlacedOrder; held?: Held }> {
  if (!earlier) return {};
  if (earlier.status !== "pending") {
    return { placed: { code: earlier.code, token, time: earlier.time_min, date: earlier.service_date, movedToLaterBlock: false } };
  }
  const matches =
    earlier.kind === same.kind && earlier.service_date === same.date && earlier.subtotal_cents === same.subtotal && earlier.tip_cents === same.tip;
  if (matches) {
    return { held: { id: earlier.id, code: earlier.code, time: earlier.time_min, movedToLaterBlock: false, earlierTryAt: earlier.charge_started_at ?? undefined } };
  }
  if (earlier.charge_started_at) {
    throw new ApiError(409, "Your last payment is still being checked. Please wait a few minutes and try again, or call us at (609) 368-6224.");
  }
  await sql`delete from orders where id = ${earlier.id} and status = 'pending'`;
  return {};
}

/**
 * Charges the card for an order on hold. A clear "no" from the card company
 * lets the hold go. No clear answer keeps it, so the same request sent again
 * finishes the order without charging twice.
 */
async function chargeHeld(sql: Sql, held: Held, request: Parameters<typeof charge>[1], mode: ReturnType<typeof paymentMode>): Promise<ChargeResult> {
  await sql`update orders set charge_started_at = coalesce(charge_started_at, now()) where id = ${held.id}`;
  try {
    return await charge(mode, { ...request, earlierTryAt: held.earlierTryAt });
  } catch (error) {
    const refused = error instanceof ApiError && !(error instanceof PaymentUnknown) && !(error instanceof SquareUnreachable);
    if (refused) await sql`delete from orders where id = ${held.id} and status = 'pending'`;
    throw error;
  }
}

/**
 * After the card is charged the held order must still be there. If it is
 * not, and no finished order took its place, the money goes straight back.
 */
async function lostAfterCharge(sql: Sql, stored: string, token: string, held: Held, payment: ChargeResult, total: number, mode: ReturnType<typeof paymentMode>): Promise<PlacedOrder> {
  const now = await earlierOrder(sql, stored);
  if (now && now.status !== "pending") {
    return { code: now.code, token, time: now.time_min, date: now.service_date, movedToLaterBlock: held.movedToLaterBlock };
  }
  try {
    await refund(mode, { paymentId: payment.paymentId, amountCents: total, idempotencyKey: `orphan-${held.code}`, reason: "The order could not be saved" });
    await logActivity(sql, "system", "refunded a payment whose order could not be saved", undefined, { code: held.code, amountCents: total });
  } catch (error) {
    await logActivity(sql, "system", "COULD NOT REFUND a payment whose order could not be saved", undefined, {
      code: held.code,
      amountCents: total,
      paymentId: payment.paymentId,
      error: String(error),
    });
    throw new ApiError(500, "Something went wrong saving your order after your card was charged. Please call us at (609) 368-6224 and we will put it right.");
  }
  throw new ApiError(500, "Something went wrong saving your order. Your card has been refunded. Please try again.");
}

/**
 * Tidies up orders left on hold with their charge started and never
 * finished (a lost connection, a crash). If the card company did take the
 * money, it is refunded; then the hold is let go. Runs in the background.
 */
export async function settleHeldOrders(sql: Sql): Promise<number> {
  const stale = await sql<{ id: string; code: string; total_cents: number; charge_started_at: Date }[]>`
    select id, code, total_cents, charge_started_at from orders
    where status = 'pending' and charge_started_at < now() - make_interval(mins => ${SETTLE_MINUTES})
    order by charge_started_at limit 20`;
  if (stale.length === 0) return 0;
  const mode = paymentMode((await clockNow(sql)).practice);
  let settled = 0;
  for (const row of stale) {
    try {
      const payment = await findPayment(mode, row.code, row.charge_started_at);
      if (payment) {
        await refund(mode, { paymentId: payment.paymentId, amountCents: row.total_cents, idempotencyKey: `orphan-${row.code}`, reason: "Online order was not completed" });
        await logActivity(sql, "system", "refunded a payment that had no order", undefined, { code: row.code, amountCents: row.total_cents });
      }
      await sql`delete from orders where id = ${row.id} and status = 'pending'`;
      settled += 1;
    } catch (error) {
      // Leave it for the next round.
      console.error("Could not settle a held order", row.code, error);
    }
  }
  return settled;
}

/**
 * Places an online pickup order: checks it, holds a pickup time, charges the
 * card, then puts the order on the board. If the card fails the time is let
 * go and nothing is kept.
 */
export async function placeOnlineOrder(sql: Sql, input: OnlineOrderInput): Promise<PlacedOrder> {
  const settings = await getSettings(sql);
  const current = await clockNow(sql);
  if (!settings.onlineOrdering) throw new ApiError(409, "Online ordering is switched off right now. Please call us to order.");

  const items = checked(input.items, "pickup", settings);
  const pies = pieCount(items);
  const name = cleanName(input.name);
  const phone = cleanPhone(input.phone);
  const email = cleanEmail(input.email);
  const date = input.date;
  const block = Number(input.block);
  if (!isDay(date)) throw bad("Please choose a pickup day.");
  if (date < current.date || date > addDays(current.date, settings.preorderDays)) {
    throw bad(`Orders can be placed up to ${settings.preorderDays} days ahead.`);
  }
  const window = pickupWindow(settings, date);
  if (!window) throw new ApiError(409, "We are closed that day. Please choose another day.");
  if (!Number.isInteger(block) || block % 5 !== 0 || block < window.firstBlock || block > window.lastBlock) {
    throw bad("Please choose a pickup time.");
  }

  const lines = boardLines(items);
  const subtotal = lines.reduce((sum, line) => sum + line.price, 0);
  const tip = tipAmount(input.tipCents, subtotal);
  const key = idempotencyKey(input.idempotencyKey);
  const stored = storedKey(key);
  const token = manageToken(key);
  const mode = paymentMode(current.practice);

  const before = await resume(sql, await earlierOrder(sql, stored), token, { kind: "pickup", date, subtotal, tip });
  if (before.placed) return before.placed;

  // Step 1: hold a time. The day's row is locked so two orders arriving at
  // the same moment cannot be given the same minute.
  const held: Held | null =
    before.held ??
    (await sql.begin(async (tx: Tx) => {
      await tx`insert into day_state (service_date) values (${date}) on conflict do nothing`;
      await tx`select 1 from day_state where service_date = ${date} for update`;
      // The same request may have got here first while this one waited for the day.
      if (await earlierOrder(tx, stored)) throw new ApiError(409, "Your order is already being placed. Please wait a moment.", { wait: true });
      await tx`
        delete from orders
        where status = 'pending' and charge_started_at is null and created_at < now() - make_interval(mins => ${HOLD_MINUTES})`;
      const request = await pickupRequest(tx, date, pies, current, settings);
      const assigned = request && assignPickupTime(block, request);
      if (!assigned) return null;
      const code = await newOrderCode(tx);
      const [row] = await tx<{ id: string }[]>`
        insert into orders (code, service_date, kind, source, time_min, name, phone, email, status, subtotal_cents, tip_cents,
                            total_cents, customer_id, manage_token_hash, idempotency_key)
        values (${code}, ${date}, 'pickup', 'online', ${assigned.time}, ${name}, ${phone}, ${email}, 'pending', ${subtotal}, ${tip},
                ${subtotal + tip}, ${input.customerId ?? null}, ${hashToken(token)}, ${stored})
        on conflict (idempotency_key) do nothing
        returning id`;
      // The same request arrived twice at once and the other one got here first.
      if (!row) throw new ApiError(409, "Your order is already being placed. Please wait a moment.", { wait: true });
      await insertItems(tx, row.id, lines);
      return { id: row.id, code, ...assigned };
    }));
  if (!held) {
    throw new ApiError(409, "Sorry, that time has just filled up and there is nothing later that day. Please choose another day.", {
      refreshTimes: true,
    });
  }

  // Step 2: charge the card.
  const payment = await chargeHeld(
    sql,
    held,
    {
      amountCents: subtotal,
      tipCents: tip,
      sourceId: String(input.sourceId ?? ""),
      idempotencyKey: stored,
      reference: held.code,
      note: `Online pickup ${formatTime(held.time)} ${name}`,
      email,
      lines: chargeLines(items),
    },
    mode,
  );

  // Step 3: the order is real. Put it on the board and write to the customer.
  const saved = await sql.begin(async (tx: Tx) => {
    const [row] = await tx`
      update orders
      set status = 'open', paid = true, payment_method = ${payment.method}, square_payment_id = ${payment.paymentId},
          square_order_id = ${payment.squareOrderId ?? null}, updated_at = now()
      where id = ${held.id} and status = 'pending'
      returning id`;
    if (!row) return false;
    const mail: EmailOrder = {
      id: held.id,
      code: held.code,
      date,
      time: held.time,
      name,
      email,
      items,
      subtotal,
      tip,
      total: subtotal + tip,
      kind: "pickup",
      manageUrl: `${input.origin}/order/${held.code}?k=${token}`,
    };
    const message = confirmationEmail(mail, settings.cancelCutoffMinutes);
    await saveEmail(tx, { to: email, ...message, orderId: held.id });
    await logActivity(tx, `customer ${name}`, "placed an online order", held.id);
    return true;
  });
  if (!saved) return lostAfterCharge(sql, stored, token, held, payment, subtotal + tip, mode);

  return { code: held.code, token, time: held.time, date, movedToLaterBlock: held.movedToLaterBlock };
}

// Ordering from a phone inside the restaurant

export interface InPersonOrderInput {
  mode: "dineIn" | "walkIn";
  table?: unknown;
  /** The key from the code the guest scanned (see table-keys.ts). */
  tableKey?: unknown;
  items: unknown;
  name: unknown;
  email?: unknown;
  tipCents?: unknown;
  /** "card" pays now on the phone; "later" pays staff at the reader. */
  pay: unknown;
  sourceId?: unknown;
  idempotencyKey: unknown;
  customerId?: string;
  origin: string;
}

/** Whether phones can order inside the restaurant right now, and how they pay. */
export function inPersonOrdering(
  settings: Settings,
  current: Now,
  mode: "dineIn" | "walkIn",
): { open: boolean; message?: string; payOnPhone: boolean; payLater: boolean } {
  const enabled = mode === "dineIn" ? settings.dineInPhoneOrdering : settings.walkInPhoneOrdering;
  const closed = { open: false, payOnPhone: false, payLater: false };
  if (!enabled) return { ...closed, message: "Ordering by phone is not switched on. Please order with our staff." };
  const hours = hoursOn(settings, current.date);
  if (!hours || current.minutes < hours.open || current.minutes >= hours.close) {
    return { ...closed, message: "The kitchen is closed right now." };
  }
  // Walk-in orders always pay when ordering. Tables follow the admin switch.
  const payOnPhone = mode === "walkIn" || settings.dineInPayment === "phone";
  return { open: true, payOnPhone, payLater: !payOnPhone };
}

export async function placeInPersonOrder(sql: Sql, input: InPersonOrderInput): Promise<PlacedOrder> {
  const settings = await getSettings(sql);
  const current = await clockNow(sql);
  const state = inPersonOrdering(settings, current, input.mode);
  if (!state.open) throw new ApiError(409, state.message ?? "Ordering is closed.");

  const table = input.mode === "dineIn" ? String(input.table ?? "").toLowerCase() : undefined;
  if (input.mode === "dineIn" && !TABLES.includes(table!)) throw bad("We could not tell which table you are at. Please scan the code on your table again.");
  if (!(await tableKeyRight(sql, table ?? COUNTER, input.tableKey))) throw new ApiError(403, scanAgain);
  const items = checked(input.items, "inPerson", settings);
  const name = cleanName(input.name);
  const email = input.email ? cleanEmail(input.email) : undefined;
  const payNow = state.payOnPhone;
  if ((input.pay === "card") !== payNow) throw bad("Please refresh the page and try again.");

  const lines = boardLines(items);
  const subtotal = lines.reduce((sum, line) => sum + line.price, 0);
  const tip = payNow ? tipAmount(input.tipCents, subtotal) : 0;
  const key = idempotencyKey(input.idempotencyKey);
  const stored = storedKey(key);
  const token = manageToken(key);
  const mode = paymentMode(current.practice);
  const kind = input.mode;
  const who = kind === "dineIn" ? `ordered from table ${table}` : "ordered at the counter";

  const before = await resume(sql, await earlierOrder(sql, stored), token, { kind, date: current.date, subtotal, tip });
  if (before.placed) return before.placed;

  // An order paid on the phone is held off the board until the card is charged.
  let held = before.held;
  if (!held) {
    const time = Math.min(current.minutes + settings.inPersonLeadMinutes, 1439);
    const code = await newOrderCode(sql);
    const id = await sql.begin(async (tx: Tx) => {
      const [row] = await tx<{ id: string }[]>`
        insert into orders (code, service_date, kind, source, time_min, name, email, table_code, to_go, status,
                            subtotal_cents, tip_cents, total_cents, customer_id, manage_token_hash, idempotency_key)
        values (${code}, ${current.date}, ${kind}, 'online', ${time}, ${name}, ${email ?? null},
                ${kind === "dineIn" ? table! : "counter"}, ${kind === "walkIn"}, ${payNow ? "pending" : "open"},
                ${subtotal}, ${tip}, ${subtotal + tip}, ${input.customerId ?? null}, ${hashToken(token)}, ${stored})
        on conflict (idempotency_key) do nothing
        returning id`;
      if (!row) throw new ApiError(409, "Your order is already being placed. Please wait a moment.", { wait: true });
      await insertItems(tx, row.id, lines);
      if (!payNow) await logActivity(tx, `customer ${name}`, who, row.id);
      return row.id;
    });
    if (!payNow) return { code, token, time, date: current.date, movedToLaterBlock: false };
    held = { id, code, time, movedToLaterBlock: false };
  }

  const payment = await chargeHeld(
    sql,
    held,
    {
      amountCents: subtotal,
      tipCents: tip,
      sourceId: String(input.sourceId ?? ""),
      idempotencyKey: stored,
      reference: held.code,
      note: kind === "dineIn" ? `Table ${table} ${name}` : `Walk-in ${name}`,
      email,
      lines: chargeLines(items),
    },
    mode,
  );

  const { id, code, time } = held;
  const saved = await sql.begin(async (tx: Tx) => {
    const [row] = await tx`
      update orders
      set status = 'open', paid = true, payment_method = ${payment.method}, square_payment_id = ${payment.paymentId},
          square_order_id = ${payment.squareOrderId ?? null}, updated_at = now()
      where id = ${id} and status = 'pending'
      returning id`;
    if (!row) return false;
    if (email) {
      const message = confirmationEmail(
        { id, code, date: current.date, time, name, email, items, subtotal, tip, total: subtotal + tip, kind, table, manageUrl: `${input.origin}/order/${code}?k=${token}` },
        settings.cancelCutoffMinutes,
      );
      await saveEmail(tx, { to: email, ...message, orderId: id });
    }
    await logActivity(tx, `customer ${name}`, who, id);
    return true;
  });
  if (!saved) return lostAfterCharge(sql, stored, token, held, payment, subtotal + tip, mode);
  return { code, token, time, date: current.date, movedToLaterBlock: false };
}

// What a customer sees of their order

export interface CustomerOrder {
  code: string;
  date: string;
  time: number;
  kind: OrderKind;
  status: OrderStatus;
  name: string;
  table?: string;
  items: { title: string; text: string; price: number; item: OrderItem }[];
  subtotal: number;
  tip: number;
  total: number;
  paid: boolean;
  refunded: number;
  /** True while the customer may still cancel online. */
  canCancel: boolean;
  /** Pies in the oven or out, for a simple progress line. */
  progress: { pies: number; inOven: number; out: number };
}

function canCancelOnline(row: OrderRow, order: BoardOrder, current: Now, settings: Settings): boolean {
  if (row.status !== "open" || row.kind !== "pickup" || row.source !== "online") return false;
  if (order.items.some((item) => item.stage !== "waiting")) return false;
  if (row.service_date < current.date) return false;
  const minutesAway = daysBetween(current.date, row.service_date) * 24 * 60 + row.time_min - current.minutes;
  return minutesAway >= settings.cancelCutoffMinutes;
}

function customerOrder(row: OrderRow, order: BoardOrder, current: Now, settings: Settings): CustomerOrder {
  const pies = order.items.filter((item) => item.pies > 0);
  return {
    code: row.code,
    date: row.service_date,
    time: row.time_min,
    kind: row.kind,
    status: row.status,
    name: row.name ?? "",
    table: row.table_code ?? undefined,
    items: order.items.map((item) => ({ title: describeItem(item.item), text: item.text, price: item.price, item: item.item })),
    subtotal: row.subtotal_cents,
    tip: row.tip_cents,
    total: row.total_cents,
    paid: row.paid,
    refunded: row.refunded_cents,
    canCancel: canCancelOnline(row, order, current, settings),
    progress: {
      pies: pies.length,
      inOven: pies.filter((item) => item.stage === "in").length,
      out: pies.filter((item) => item.stage === "out").length,
    },
  };
}

/** Finds an order for its customer: by the link's token, or their account. */
async function orderForCustomer(sql: Db, code: string, access: { token?: string; customerId?: string }) {
  const [found] = await ordersWhere(sql, sql`o.code = ${code.toUpperCase()} and o.status <> 'pending'`);
  const byToken = found && access.token && found.row.manage_token_hash === hashToken(access.token);
  const byAccount = found && access.customerId && found.row.customer_id === access.customerId;
  if (!found || !(byToken || byAccount)) throw new ApiError(404, "We could not find that order. Please use the link in your confirmation email.");
  return found;
}

/**
 * Adds a guest order to a customer's account. The secret from the order's
 * own link is the proof that it is theirs; a matching email is not enough.
 */
export async function claimOrder(sql: Db, code: string, token: string, customerId: string): Promise<void> {
  await sql`
    update orders set customer_id = ${customerId}
    where code = ${code.toUpperCase()} and customer_id is null and status <> 'pending' and manage_token_hash = ${hashToken(token)}`;
}

export async function getCustomerOrder(sql: Db, code: string, access: { token?: string; customerId?: string }): Promise<CustomerOrder> {
  const found = await orderForCustomer(sql, code, access);
  return customerOrder(found.row, found.order, await clockNow(sql), await getSettings(sql));
}

export async function listCustomerOrders(sql: Db, customerId: string): Promise<CustomerOrder[]> {
  const current = await clockNow(sql);
  const settings = await getSettings(sql);
  const found = await ordersWhere(
    sql,
    sql`o.customer_id = ${customerId} and o.status <> 'pending' order by o.service_date desc, o.time_min desc limit 50`,
  );
  return found.map((entry) => customerOrder(entry.row, entry.order, current, settings));
}

function emailOrder(row: OrderRow, order: BoardOrder): EmailOrder {
  return {
    id: row.id,
    code: row.code,
    date: row.service_date,
    time: row.time_min,
    name: row.name ?? "",
    email: row.email ?? "",
    items: order.items.map((item) => item.item),
    subtotal: row.subtotal_cents,
    tip: row.tip_cents,
    total: row.total_cents,
    kind: row.kind,
    table: row.table_code ?? undefined,
    manageUrl: "",
  };
}

/** Refunds what is left of a card payment and records it. */
async function refundRemaining(sql: Sql, row: OrderRow, current: Now, reason: string): Promise<number> {
  const remaining = row.total_cents - row.refunded_cents;
  if (!row.paid || !row.square_payment_id || remaining <= 0) return 0;
  await refund(paymentMode(current.practice), {
    paymentId: row.square_payment_id,
    amountCents: remaining,
    idempotencyKey: `refund-${row.code}-${row.refunded_cents}`,
    reason,
  });
  // Two cancels at once send the same refund, which the card company pays once: record it once too.
  await sql`
    update orders set refunded_cents = total_cents, updated_at = now()
    where id = ${row.id} and refunded_cents = ${row.refunded_cents}`;
  return remaining;
}

export async function cancelByCustomer(sql: Sql, code: string, access: { token?: string; customerId?: string }): Promise<CustomerOrder> {
  const found = await orderForCustomer(sql, code, access);
  const current = await clockNow(sql);
  const settings = await getSettings(sql);
  if (found.row.status === "cancelled") return customerOrder(found.row, found.order, current, settings);
  if (!canCancelOnline(found.row, found.order, current, settings)) {
    throw new ApiError(409, "It is too close to your pickup time to cancel online. Please call us at (609) 368-6224.");
  }
  // Take the order off the board first, so the kitchen never starts it.
  const [changed] = await sql`
    update orders set status = 'cancelled', cancelled_at = now(), updated_at = now()
    where id = ${found.row.id} and status = 'open' returning id`;
  if (!changed) throw new ApiError(409, "This order can no longer be cancelled online. Please call us.");
  let refunded = 0;
  try {
    refunded = await refundRemaining(sql, found.row, current, "Cancelled online by the customer");
  } catch (error) {
    // No refund, no cancellation: the order goes back on the board and the customer is told.
    await sql`update orders set status = 'open', cancelled_at = null, updated_at = now() where id = ${found.row.id} and status = 'cancelled'`;
    await logActivity(sql, "system", "could not refund, so the order was not cancelled", found.row.id, { error: String(error) });
    throw new ApiError(502, "We could not refund your card just now, so your order has not been cancelled. Please try again in a minute, or call us at (609) 368-6224.");
  }
  if (found.row.email) {
    await saveEmail(sql, { to: found.row.email, ...cancelledEmail(emailOrder(found.row, found.order), refunded, Boolean(found.row.paid && found.row.square_payment_id)), orderId: found.row.id });
  }
  await logActivity(sql, `customer ${found.row.name ?? ""}`, "cancelled online", found.row.id, { refunded });
  return getCustomerOrder(sql, code, access);
}

// Staff

export interface Actor {
  name: string;
  id?: string;
  role: "employee" | "manager" | "admin";
}

/** The entry box takes one line with " / " between pies, or several lines. */
export function entryLines(text: string): string {
  return text
    .split(/\r?\n|\s+\/\s+/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join("\n");
}

interface StaffOrderFields {
  kind: OrderKind;
  time: number;
  name: string | null;
  table: string | null;
  toGo: boolean;
  paid: boolean;
  subtotal: number;
  total: number;
  amountTyped: number | null;
  unsure: boolean;
  lines: NewItem[];
  rawText: string;
}

function readStaffOrder(text: string, date: string, current: Now, settings: Settings, fallbackTime?: number): StaffOrderFields {
  const rawText = entryLines(String(text ?? ""));
  if (rawText.length > 2000) throw bad("That is too long for one order.");
  const parsed = parseOrder(rawText);
  if (parsed.items.length === 0) throw bad("Type at least one item, for example: P pep 630 Smith");
  const lines = boardLines(parsed.items);
  const subtotal = lines.reduce((sum, line) => sum + line.price, 0);
  const kind: OrderKind = parsed.table ? "dineIn" : parsed.time !== undefined ? "pickup" : "walkIn";
  let time = parsed.time ?? fallbackTime;
  if (time === undefined) {
    if (date !== current.date) throw bad("Type a time for an order on another day, for example: P pep 630 Smith");
    time = Math.min(current.minutes + settings.inPersonLeadMinutes, 1439);
  }
  return {
    kind,
    time,
    name: parsed.name ?? null,
    table: parsed.table ?? (kind === "walkIn" ? "counter" : null),
    toGo: parsed.toGo || kind === "walkIn",
    paid: parsed.paid,
    subtotal,
    total: parsed.amountTyped ?? subtotal,
    amountTyped: parsed.amountTyped ?? null,
    unsure: parsed.price.unsure && parsed.amountTyped === undefined,
    lines,
    rawText,
  };
}

/** Adds an order typed by staff in shorthand. Staff may use any time. */
export async function createStaffOrder(sql: Sql, input: { text: string; date?: string; actor: Actor }): Promise<BoardOrder> {
  const current = await clockNow(sql);
  const settings = await getSettings(sql);
  const date = input.date ?? current.date;
  if (!isDay(date)) throw bad("That day does not look right.");
  const fields = readStaffOrder(input.text, date, current, settings);
  const id = await sql.begin(async (tx: Tx) => {
    const code = await newOrderCode(tx);
    const [row] = await tx<{ id: string }[]>`
      insert into orders (code, service_date, kind, source, time_min, name, table_code, to_go, status, paid, payment_method,
                          subtotal_cents, total_cents, amount_typed_cents, price_unsure, raw_text, created_by)
      values (${code}, ${date}, ${fields.kind}, 'staff', ${fields.time}, ${fields.name}, ${fields.table}, ${fields.toGo}, 'open',
              ${fields.paid}, ${fields.paid ? "register" : null}, ${fields.subtotal}, ${fields.total}, ${fields.amountTyped},
              ${fields.unsure}, ${fields.rawText}, ${input.actor.id ?? null})
      returning id`;
    await insertItems(tx, row.id, fields.lines);
    await logActivity(tx, input.actor.name, "added an order", row.id);
    return row.id;
  });
  return (await findOrder(sql, id)).order;
}

/** The shorthand that would recreate an order, for the edit box. */
export function shorthandFor(order: BoardOrder): string {
  if (order.rawText) return order.rawText;
  const lines = order.items.map((item) => item.text);
  const last = [order.kind === "pickup" ? formatTime(order.time) : "", order.table && order.table !== "counter" ? order.table : "", order.name ?? ""]
    .filter(Boolean)
    .join(" ");
  if (lines.length > 0 && last) lines[lines.length - 1] += ` ${last}`;
  return lines.join("\n");
}

/** Replaces an order's items and details with newly typed shorthand. */
export async function editStaffOrder(sql: Sql, id: string, input: { text: string; actor: Actor }): Promise<BoardOrder> {
  const found = await findOrder(sql, id);
  if (found.row.status === "cancelled") throw bad("That order was cancelled.");
  const current = await clockNow(sql);
  const settings = await getSettings(sql);
  const fields = readStaffOrder(input.text, found.row.service_date, current, settings, found.row.time_min);
  const paidByCard = found.row.paid && found.row.payment_method !== "register";
  await sql.begin(async (tx: Tx) => {
    // Keep the IN and OUT stamps of lines that did not change.
    const old = await tx<ItemRow[]>`select * from order_items where order_id = ${id} order by position`;
    await tx`delete from order_items where order_id = ${id}`;
    await insertItems(tx, id, fields.lines);
    const unused = [...old];
    const fresh = await tx<{ id: string; text: string }[]>`select id, text from order_items where order_id = ${id} order by position`;
    for (const line of fresh) {
      const index = unused.findIndex((entry) => entry.text === line.text);
      if (index < 0) continue;
      const [match] = unused.splice(index, 1);
      await tx`update order_items set stage = ${match.stage}, in_at = ${match.in_at}, out_at = ${match.out_at} where id = ${line.id}`;
    }
    if (found.row.source === "online") {
      // An online order keeps its customer and kind. One already paid by card
      // keeps what was paid; one still to be paid at the register owes the new total.
      await tx`
        update orders
        set time_min = ${fields.time}, raw_text = ${fields.rawText},
            subtotal_cents = ${paidByCard ? found.row.subtotal_cents : fields.subtotal},
            total_cents = ${paidByCard ? found.row.total_cents : fields.subtotal + found.row.tip_cents},
            price_unsure = ${paidByCard ? found.row.price_unsure : fields.unsure}, updated_at = now()
        where id = ${id}`;
    } else {
      await tx`
        update orders
        set kind = ${fields.kind}, time_min = ${fields.time}, name = ${fields.name}, table_code = ${fields.table},
            to_go = ${fields.toGo}, subtotal_cents = ${fields.subtotal},
            total_cents = ${paidByCard ? found.row.total_cents : fields.total}, amount_typed_cents = ${fields.amountTyped},
            price_unsure = ${fields.unsure}, raw_text = ${fields.rawText},
            paid = ${found.row.paid || fields.paid},
            payment_method = ${found.row.payment_method ?? (fields.paid ? "register" : null)}, updated_at = now()
        where id = ${id}`;
    }
    await logActivity(tx, input.actor.name, "changed an order", id, { before: shorthandFor(found.order), after: fields.rawText });
  });
  return (await findOrder(sql, id)).order;
}

/** Stamps a pie IN or OUT, or takes a stamp back. */
export async function setItemStage(sql: Db, itemId: string, stage: PieStage, actor: Actor): Promise<void> {
  if (!["waiting", "in", "out"].includes(stage)) throw bad("Unknown stamp.");
  const current = await clockNow(sql);
  const at = current.instant;
  const [row] = await sql<{ order_id: string }[]>`
    update order_items
    set stage = ${stage},
        in_at = case when ${stage}::text = 'waiting' then null else coalesce(in_at, ${at}::timestamptz) end,
        out_at = case when ${stage}::text = 'out' then ${at}::timestamptz else null end
    where id = ${itemId} returning order_id`;
  if (!row) throw new ApiError(404, "That line is no longer on the board.");
  // Taking a stamp back reopens an order that was marked done.
  if (stage !== "out") await sql`update orders set status = 'open', done_at = null where id = ${row.order_id} and status = 'done'`;
  await logActivity(sql, actor.name, stage === "waiting" ? "cleared a stamp" : `stamped ${stage.toUpperCase()}`, row.order_id, { itemId });
}

/** Marks an order handed over (done) or brings it back. */
export async function setOrderDone(sql: Db, id: string, done: boolean, actor: Actor): Promise<void> {
  const [row] = await sql`
    update orders set status = ${done ? "done" : "open"}, done_at = ${done ? sql`now()` : null}, updated_at = now()
    where id = ${id} and status in ('open', 'done') returning id`;
  if (!row) throw new ApiError(404, "That order could not be found.");
  await logActivity(sql, actor.name, done ? "marked an order done" : "reopened an order", id);
}

/** Marks an order paid at the register, or not paid. */
export async function setOrderPaid(sql: Db, id: string, paid: boolean, actor: Actor): Promise<void> {
  const found = await findOrder(sql, id);
  if (found.row.paid && found.row.payment_method !== "register") throw bad("This order was paid by card online.");
  await sql`update orders set paid = ${paid}, payment_method = ${paid ? "register" : null}, updated_at = now() where id = ${id}`;
  await logActivity(sql, actor.name, paid ? "marked an order paid" : "marked an order not paid", id);
}

/** Moves an order to another time. Staff may use any time, even a full one. */
export async function moveOrder(sql: Db, id: string, time: number, actor: Actor): Promise<void> {
  if (!Number.isInteger(time) || time < 0 || time > 1439) throw bad("That time does not look right.");
  const [row] = await sql`update orders set time_min = ${time}, updated_at = now() where id = ${id} returning id`;
  if (!row) throw new ApiError(404, "That order could not be found.");
  await logActivity(sql, actor.name, `moved an order to ${formatTime(time)}`, id);
}

/**
 * Cancels an order. One paid by card online is refunded in full, which only
 * an admin may do.
 */
export async function cancelByStaff(sql: Sql, id: string, actor: Actor): Promise<void> {
  const found = await findOrder(sql, id);
  const current = await clockNow(sql);
  const owed = found.row.paid && found.row.square_payment_id ? found.row.total_cents - found.row.refunded_cents : 0;
  // Cancelling again is only worth doing when money is still owed back.
  if (found.row.status === "cancelled" && owed <= 0) return;
  if (owed > 0 && actor.role !== "admin") {
    throw new ApiError(403, "This order was paid by card. Only an admin can cancel and refund it.");
  }
  // The money goes back first. If the refund fails the order stays as it was.
  let refunded = 0;
  try {
    if (owed > 0) refunded = await refundRemaining(sql, found.row, current, `Cancelled by ${actor.name}`);
  } catch (error) {
    await logActivity(sql, actor.name, "tried to cancel, but the refund failed", id, { error: String(error) });
    throw new ApiError(502, "The refund did not go through, so the order has not been cancelled. Please try again, or refund it in Square.");
  }
  await sql`update orders set status = 'cancelled', cancelled_at = coalesce(cancelled_at, now()), updated_at = now() where id = ${id}`;
  if (found.row.email && found.row.source === "online") {
    await saveEmail(sql, { to: found.row.email, ...cancelledEmail(emailOrder(found.row, found.order), refunded, Boolean(found.row.paid && found.row.square_payment_id)), orderId: id });
  }
  await logActivity(sql, actor.name, "cancelled an order", id, { refunded });
}

/** Admin: refunds part or all of a card payment without cancelling. */
/**
 * `seenRefundedCents` is how much the screen showed as already refunded when
 * the button was pressed. If the order has been refunded since (a second
 * press, or someone else), nothing is paid out and the admin is asked to look again.
 */
export async function refundOrder(sql: Sql, id: string, amountCents: number, actor: Actor, seenRefundedCents: number): Promise<void> {
  if (actor.role !== "admin") throw new ApiError(403, "Only an admin can refund.");
  const found = await findOrder(sql, id);
  if (seenRefundedCents !== found.row.refunded_cents) {
    throw new ApiError(409, "This order has just been refunded. Look at it again before refunding any more.");
  }
  const remaining = found.row.total_cents - found.row.refunded_cents;
  if (!found.row.paid || !found.row.square_payment_id) throw bad("This order was not paid by card, so there is nothing to refund here.");
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > remaining) {
    throw bad("That is more than is left to refund on this order.");
  }
  const current = await clockNow(sql);
  try {
    await refund(paymentMode(current.practice), {
      paymentId: found.row.square_payment_id,
      amountCents,
      idempotencyKey: `refund-${found.row.code}-${found.row.refunded_cents}`,
      reason: `Refund by ${actor.name}`,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) throw error;
    throw new ApiError(502, "The refund did not go through. Nothing has changed. Please try again, or refund it in Square.");
  }
  // The same refund pressed twice is paid once by the card company: record it once too.
  const [recorded] = await sql`
    update orders set refunded_cents = refunded_cents + ${amountCents}, updated_at = now()
    where id = ${id} and refunded_cents = ${found.row.refunded_cents} returning id`;
  if (recorded) await logActivity(sql, actor.name, "refunded", id, { amountCents });
}

/** Takes a pickup time off online ordering, or puts it back. */
export async function setBlockClosed(sql: Db, date: string, block: number, closed: boolean, actor: Actor): Promise<void> {
  if (!isDay(date) || !Number.isInteger(block) || block % 5 !== 0 || block < 0 || block > 1435) throw bad("That time does not look right.");
  if (closed) await sql`insert into closed_blocks (service_date, block_min) values (${date}, ${block}) on conflict do nothing`;
  else await sql`delete from closed_blocks where service_date = ${date} and block_min = ${block}`;
  await logActivity(sql, actor.name, `${closed ? "closed" : "reopened"} ${formatTime(block)} for online orders`, undefined, { date });
}

/** Closes or reopens every remaining pickup time of the day at once. */
export async function setAllBlocksClosed(sql: Sql, date: string, closed: boolean, actor: Actor): Promise<void> {
  const settings = await getSettings(sql);
  const current = await clockNow(sql);
  const window = pickupWindow(settings, date);
  if (!window) return;
  const from = date === current.date ? Math.max(window.firstBlock, blockStart(current.minutes, timingFor(settings, date))) : window.firstBlock;
  await sql.begin(async (tx: Tx) => {
    await tx`delete from closed_blocks where service_date = ${date} and block_min >= ${from}`;
    if (closed) {
      for (let block = from; block <= window.lastBlock; block += 5) {
        await tx`insert into closed_blocks (service_date, block_min) values (${date}, ${block})`;
      }
    }
    await logActivity(tx, actor.name, closed ? "paused online orders for the rest of the day" : "reopened online orders", undefined, { date });
  });
}

/** Order history for the staff screens. */
export async function searchOrders(
  sql: Db,
  filter: { date?: string; from?: string; to?: string; text?: string; limit?: number },
): Promise<(BoardOrder & { date: string; email?: string })[]> {
  const text = filter.text?.trim();
  const like = text ? `%${text.replace(/[%_]/g, "")}%` : null;
  // One day is listed whole, so its totals are right on the busiest night. A search shows the newest.
  const limit = filter.date && !text ? 2000 : Math.min(filter.limit ?? 200, 500);
  const found = await ordersWhere(
    sql,
    sql`o.status <> 'pending'
      ${filter.date ? sql`and o.service_date = ${filter.date}` : sql``}
      ${filter.from ? sql`and o.service_date >= ${filter.from}` : sql``}
      ${filter.to ? sql`and o.service_date <= ${filter.to}` : sql``}
      ${like ? sql`and (o.name ilike ${like} or o.phone ilike ${like} or o.email ilike ${like} or o.code ilike ${like} or o.raw_text ilike ${like})` : sql``}
      order by o.service_date desc, o.time_min desc limit ${limit}`,
  );
  return found.map((entry) => ({ ...entry.order, date: entry.row.service_date, email: entry.row.email ?? undefined }));
}

export async function getStaffOrder(sql: Db, id: string): Promise<BoardOrder & { date: string; email?: string; shorthand: string }> {
  const found = await findOrder(sql, id);
  return { ...found.order, date: found.row.service_date, email: found.row.email ?? undefined, shorthand: shorthandFor(found.order) };
}

/**
 * Saving and changing orders. Every screen goes through these functions, so
 * the rules (pickup times, block limits, who may cancel) live in one place.
 */

import { type BoardDay, type BoardItem, type BoardOrder, type OrderStatus, type PaymentMethod } from "@/lib/board";
import { describeItem } from "@/lib/describe";
import { checkItems, OrderProblem, type OrderingMode } from "@/lib/order-check";
import { pieCount, type OrderItem, type PieStage } from "@/lib/order";
import {
  findPickupMinute,
  inPersonTime,
  availablePickupBlocks,
  blockStart,
  formatTime,
  type BoardEntry,
  type OrderKind,
  type PickupRequest,
} from "@/lib/pickup-times";
import { priceItem } from "@/lib/pricing";
import { hoursOn, pickupWindow, timingFor, type Settings } from "@/lib/settings";
import { entryLines, parseOrder, replacePickupTime, toShorthand } from "@/lib/shorthand";
import { staffKind, staffQuote, type StaffMode } from "@/lib/staff-schedule";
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
  changed_after_start: boolean;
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
    changedAfterStart: row.changed_after_start,
    items: items.map(boardItem),
    createdAt: Math.floor(row.created_at.getTime() / 1000),
  };
}

const orderColumns = (sql: Db) => sql`
  o.id, o.code, o.service_date::text as service_date, o.kind, o.source, o.time_min, o.name, o.phone, o.email,
  o.table_code, o.to_go, o.status, o.paid, o.payment_method, o.subtotal_cents, o.tip_cents, o.total_cents,
  o.amount_typed_cents, o.price_unsure, o.raw_text, o.note, o.customer_id, o.square_payment_id, o.refunded_cents,
  o.manage_token_hash, o.created_at, o.changed_after_start`;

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
  const [revision] = await sql`select updated_at::text as stamp from settings`;
  const config = settings ?? (await getSettings(sql));
  // Read the version first: if something changes while we read, the board
  // sees an older number and simply asks again.
  const version = await dayVersion(sql, date);
  const found = await ordersWhere(sql, sql`o.service_date = ${date} and o.status <> 'pending' order by o.time_min, o.created_at`);
  const timing = timingFor(config, date);
  return {
    date,
    version,
    settingsVersion: revision.stamp,
    now: { date: at.date, minutes: at.minutes, pretend: at.pretend },
    practice: at.practice,
    window: pickupWindow(config, date),
    timing,
    hours: hoursOn(config, date),
    held: (await capacityRows(sql, date, date, true)).map(toEntry),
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

/** Keep the service-day lock short, even on a large order. Match each old stamp once. */
async function insertItems(sql: Db, orderId: string, lines: NewItem[], previous: ItemRow[] = []): Promise<void> {
  const unused = [...previous];
  const rows = lines.map((line, position) => {
    const index = unused.findIndex(old => old.text === line.text);
    const old = index < 0 ? undefined : unused.splice(index, 1)[0];
    return { ...line, position, stage: old?.stage ?? "waiting", in_at: old?.in_at, out_at: old?.out_at };
  });
  await sql`
    insert into order_items (order_id, position, item, text, pies, price_cents, unsure, stage, in_at, out_at)
    select ${orderId}, position, item, text, pies, price, unsure, stage, in_at, out_at
    from jsonb_to_recordset(${sql.json(rows as never)}::jsonb)
      as line(position int, item jsonb, text text, pies int, price int, unsure boolean, stage text, in_at timestamptz, out_at timestamptz)`;
}

/** A failed queue insert must not roll back a completed charge or refund. */
async function queueOrderEmail(tx: Tx, email: Parameters<typeof saveEmail>[1]) {
  try {
    await tx.savepoint(inner => saveEmail(inner, email));
  } catch {
    await logActivity(tx, "system", "could not queue order email", email.orderId);
    console.error("Could not queue order email", email.orderId);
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
interface CapacityRow { id: string; day: string; time_min: number; kind: OrderKind; pies: number }
const toEntry = (row: CapacityRow): BoardEntry => ({ time: row.time_min, kind: row.kind, pies: row.pies });

async function capacityRows(sql: Db, from: string, to = from, heldOnly = false) {
  return sql<CapacityRow[]>`
    select o.id, o.service_date::text as day, o.time_min, o.kind, coalesce(sum(i.pies), 0)::int as pies
    from orders o left join order_items i on i.order_id = o.id
    where o.service_date between ${from} and ${to}
      and ((not ${heldOnly} and o.status in ('open', 'done')) or (o.status = 'pending'
        and (o.charge_started_at is not null or o.created_at > now() - make_interval(mins => ${HOLD_MINUTES}))))
    group by o.id`;
}

/** Take all booking decisions in day order. Re-read clock and settings after waiting. */
export async function lockService(tx: Tx, date: string) {
  await tx`insert into day_state (service_date) values (${date}) on conflict do nothing`;
  await tx`select 1 from day_state where service_date = ${date} for update`;
  await tx`select 1 from settings for share`;
  return { current: await clockNow(tx), settings: await getSettings(tx) };
}

function pickupRequest(date: string, pies: number, current: Now, settings: Settings, entries: BoardEntry[], closedBlocks: number[]): PickupRequest | null {
  const window = pickupWindow(settings, date);
  if (!window || date < current.date) return null;
  return {
    now: date === current.date ? current.minutes : -1440,
    pies, entries, settings: timingFor(settings, date), closedBlocks,
    ...window, lastMinute: hoursOn(settings, date)!.close - 1,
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
  firstMinute?: number;
  earliestMinute?: number;
  lastMinute?: number;
  date: string;
  /** Block start times the customer can choose. */
  blocks: number[];
  /** Why there are none: "closed", "full" or "over" (too late today). */
  reason?: "closed" | "full" | "over";
}

/** The days and times an online order of this many pies could be collected. */
export async function pickupDays(sql: Db, pies: number): Promise<{ open: boolean; message?: string; days: PickupDay[]; now?: number }> {
  const settings = await getSettings(sql);
  const current = await clockNow(sql);
  if (!settings.onlineOrdering) {
    return { open: false, message: "Online ordering is switched off right now. Please call us to order.", days: [] };
  }
  const days: PickupDay[] = [];
  const end = addDays(current.date, settings.preorderDays);
  const rows = await capacityRows(sql, current.date, end);
  const closed = await sql<{ day: string; block_min: number }[]>`
    select service_date::text as day, block_min from closed_blocks where service_date between ${current.date} and ${end}`;
  for (let offset = 0; offset <= settings.preorderDays; offset++) {
    const date = addDays(current.date, offset);
    const request = pickupRequest(date, pies, current, settings,
      rows.filter(row => row.day === date).map(toEntry), closed.filter(row => row.day === date).map(row => row.block_min));
    if (!request) {
      days.push({ date, blocks: [], reason: "closed" });
      continue;
    }
    const blocks = availablePickupBlocks(request);
    const firstMinute = blocks.length ? findPickupMinute(blocks[0], request) ?? undefined : undefined;
    const over = offset === 0 && current.minutes + settings.pickupLeadMinutes > Math.min(request.lastBlock + 4, request.lastMinute ?? 1439);
    days.push({ date, blocks, firstMinute,
      earliestMinute: Math.max(request.now + request.settings.pickupLeadMinutes, request.firstBlock ?? 0),
      lastMinute: request.lastMinute, reason: blocks.length > 0 ? undefined : over ? "over" : "full" });
  }
  if (days.every((day) => day.reason === "closed")) {
    return { open: false, message: settings.season.closed ? settings.season.banner : "We are closed for the next few days.", days };
  }
  return { open: true, days, now: current.minutes };
}

export interface OnlineOrderInput {
  /** A stale page can quote an old menu price. Compare it with the server's own calculation. */
  expectedTotalCents?: unknown;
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

/** Older clients did not send a quote. The charge amount always comes from server pricing. */
function checkQuotedTotal(quoted: unknown, total: number) {
  if (quoted !== undefined && quoted !== total) {
    throw new ApiError(409, "The menu price changed. Refresh the page and check your total before placing this order.");
  }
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
  service_date: string;
  time_min: number;
  checkout_hash: string | null;
  square_payment_id: string | null;
  charge_started_at: Date | null;
}

async function earlierOrder(sql: Db, stored: string): Promise<EarlierOrder | undefined> {
  const [row] = await sql<EarlierOrder[]>`
    select id, code, status, service_date::text as service_date, time_min, checkout_hash, square_payment_id, charge_started_at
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
function resume(
  earlier: EarlierOrder | undefined,
  token: string,
  checkoutHash: string,
  current: Now,
): { placed?: PlacedOrder; held?: Held } {
  if (!earlier) return {};
  // A hold made before checkout hashes were recorded must settle under its
  // original payment key. Never use a different order's items or contact info.
  if (earlier.checkout_hash !== checkoutHash && (earlier.checkout_hash || earlier.status === "pending")) {
    throw new ApiError(409, "Your last order has different details. Please check it before ordering again, or call us at (609) 368-6224.", { wait: true });
  }
  if (earlier.status !== "pending") {
    return { placed: { code: earlier.code, token, time: earlier.time_min, date: earlier.service_date, movedToLaterBlock: false } };
  }
  if (earlier.service_date < current.date || (earlier.service_date === current.date && earlier.time_min <= current.minutes)) {
    throw new ApiError(409, "That time has passed. Your card may have been charged. Please call us at (609) 368-6224 before ordering again.", { wait: true });
  }
  return { held: { id: earlier.id, code: earlier.code, time: earlier.time_min, movedToLaterBlock: false, earlierTryAt: earlier.charge_started_at ?? undefined } };
}

// A worker can make up to ten lookup requests, then create and pay the
// Square order. The claim outlasts their timeouts without holding a database
// connection open during any of them. A crash leaves an expiring claim.
const CLAIM_MINUTES = 6;

/**
 * Charges the card for an order on hold. A clear "no" from the card company
 * lets the hold go. No clear answer keeps it, so the same request sent again
 * finishes the order without charging twice.
 */
async function chargeHeld(
  sql: Sql,
  held: Held,
  request: Parameters<typeof charge>[1],
  mode: ReturnType<typeof paymentMode>,
  date: string,
  token: string,
  onSaved: (tx: Tx) => Promise<void>,
): Promise<PlacedOrder> {
  // Check that a second request hasn't already tried a charge since we read
  // the order. Otherwise this request could skip the payment lookup.
  const [claim] = await sql<{ payment_claim_until: Date }[]>`
    update orders set charge_started_at = coalesce(charge_started_at, now()), charge_mode = ${mode},
      payment_claim_until = now() + make_interval(mins => ${CLAIM_MINUTES})
    where id = ${held.id} and status = 'pending'
      and (payment_claim_until is null or payment_claim_until <= now())
      and ((charge_started_at is null and created_at > now() - make_interval(mins => ${HOLD_MINUTES}) and ${!held.earlierTryAt})
        or (charge_started_at >= now() - make_interval(mins => ${SETTLE_MINUTES}) and charge_mode = ${mode} and ${Boolean(held.earlierTryAt)}))
    returning payment_claim_until`;
  if (!claim) throw new ApiError(409, "We're checking your payment. Please wait a moment or call us at (609) 368-6224 before ordering again.", { wait: true });
  let charged = false;
  try {
    const payment = await charge(mode, { ...request, earlierTryAt: held.earlierTryAt });
    charged = true;
    const saved = await sql.begin(async (tx: Tx) => {
      const [row] = await tx`
        update orders
        set status = 'open', paid = true, payment_method = ${payment.method}, square_payment_id = ${payment.paymentId},
            square_order_id = ${payment.squareOrderId ?? null}, payment_claim_until = null, updated_at = now()
        where id = ${held.id} and status = 'pending' and payment_claim_until = ${claim.payment_claim_until}
        returning id`;
      if (!row) return false;
      await onSaved(tx);
      return true;
    });
    if (!saved) return lostAfterCharge(sql, request.idempotencyKey, token, held, payment, request.amountCents + request.tipCents, mode);
    return { code: held.code, token, time: held.time, date, movedToLaterBlock: held.movedToLaterBlock };
  } catch (error) {
    const refused = !charged && error instanceof ApiError && !(error instanceof PaymentUnknown) && !(error instanceof SquareUnreachable)
      && (!held.earlierTryAt || error.status === 402);
    const ours = sql`id = ${held.id} and status = 'pending' and payment_claim_until = ${claim.payment_claim_until}`;
    if (refused) await sql`delete from orders where ${ours}`;
    else await sql`update orders set payment_claim_until = null where ${ours}`;
    throw error;
  }
}

/**
 * After the card is charged the held order must still be there. If it is
 * not, and no finished order took its place, the money goes straight back.
 */
async function lostAfterCharge(sql: Sql, stored: string, token: string, held: Held, payment: ChargeResult, total: number, mode: ReturnType<typeof paymentMode>): Promise<PlacedOrder> {
  const now = await earlierOrder(sql, stored);
  if (now?.id === held.id && now.status === "pending") {
    // Another worker owns the hold. Its lookup will see this payment.
    throw new ApiError(409, "Your payment is still being checked. Please wait a moment and try again.", { wait: true });
  }
  if (now && now.square_payment_id === payment.paymentId) {
    return { code: now.code, token, time: now.time_min, date: now.service_date, movedToLaterBlock: held.movedToLaterBlock };
  }
  try {
    await refund(mode, { paymentId: payment.paymentId, amountCents: total, idempotencyKey: `orphan-${held.code}`, reason: "Online order was not completed" });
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
  // A crash between inserting the hold and starting the charge can't have
  // reached Square. This also covers table orders when there are no pickups.
  await sql`delete from orders where status = 'pending' and charge_started_at is null
    and created_at <= now() - make_interval(mins => ${HOLD_MINUTES})`;
  const mode = paymentMode((await clockNow(sql)).practice);
  if (mode === "off") return 0;
  const due = sql`status = 'pending' and charge_started_at < now() - make_interval(mins => ${SETTLE_MINUTES})
    and (payment_claim_until is null or payment_claim_until <= now())
    and (charge_mode = ${mode} or (charge_mode is null and ${mode !== "practice"}))`;
  const stale = await sql<{ id: string; code: string; total_cents: number; charge_started_at: Date }[]>`
    select id, code, total_cents, charge_started_at from orders where ${due} order by charge_started_at limit 20`;
  let settled = 0;
  for (const row of stale) {
    const [claim] = await sql<{ payment_claim_until: Date }[]>`
      update orders set payment_claim_until = now() + make_interval(mins => ${CLAIM_MINUTES})
      where id = ${row.id} and ${due}
      returning payment_claim_until`;
    if (!claim) continue;
    const ours = sql`id = ${row.id} and status = 'pending' and payment_claim_until = ${claim.payment_claim_until}`;
    try {
      const payment = await findPayment(mode, row.code, row.charge_started_at, row.total_cents);
      if (payment) {
        await refund(mode, { paymentId: payment.paymentId, amountCents: row.total_cents, idempotencyKey: `orphan-${row.code}`, reason: "Online order was not completed" });
        await logActivity(sql, "system", "refunded a payment that had no order", undefined, { code: row.code, amountCents: row.total_cents });
      }
      const [cleared] = await sql`delete from orders where ${ours} returning id`;
      if (cleared) settled += 1;
    } catch (error) {
      // Leave it for the next round.
      await sql`update orders set payment_claim_until = null where ${ours}`;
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
  checkQuotedTotal(input.expectedTotalCents, subtotal + tip);
  const key = idempotencyKey(input.idempotencyKey);
  const stored = storedKey(key);
  const token = manageToken(key);
  const mode = paymentMode(current.practice);

  const checkoutHash = hashToken(JSON.stringify({ kind: "pickup", date, block, items, name, phone, email, subtotal, tip }));
  const before = resume(await earlierOrder(sql, stored), token, checkoutHash, current);
  if (before.placed) return before.placed;

  // Step 1: hold a time. The day's row is locked so two orders arriving at
  // the same moment cannot be given the same minute.
  const held: Held | null =
    before.held ??
    (await sql.begin(async (tx: Tx) => {
      const locked = await lockService(tx, date);
      // The same request may have got here first while this one waited for the day.
      if (await earlierOrder(tx, stored)) throw new ApiError(409, "Your order is already being placed. Please wait a moment.", { wait: true });
      if (!locked.settings.onlineOrdering || date > addDays(locked.current.date, locked.settings.preorderDays)) return null;
      checked(input.items, "pickup", locked.settings);
      const request = pickupRequest(date, pies, locked.current, locked.settings,
        (await capacityRows(tx, date)).map(toEntry), await closedBlocksOn(tx, date));
      const time = request && findPickupMinute(block, request);
      if (time === null) return null;
      const assigned = { time, movedToLaterBlock: false };
      const code = await newOrderCode(tx);
      const [row] = await tx<{ id: string }[]>`
        insert into orders (code, service_date, kind, source, time_min, name, phone, email, status, subtotal_cents, tip_cents,
                            total_cents, customer_id, manage_token_hash, idempotency_key, checkout_hash)
        values (${code}, ${date}, 'pickup', 'online', ${assigned.time}, ${name}, ${phone}, ${email}, 'pending', ${subtotal}, ${tip},
                ${subtotal + tip}, ${input.customerId ?? null}, ${hashToken(token)}, ${stored}, ${checkoutHash})
        on conflict (idempotency_key) do nothing
        returning id`;
      // The same request arrived twice at once and the other one got here first.
      if (!row) throw new ApiError(409, "Your order is already being placed. Please wait a moment.", { wait: true });
      await insertItems(tx, row.id, lines);
      return { id: row.id, code, ...assigned };
    }));
  if (!held) {
    throw new ApiError(409, "That pickup window is no longer available. Your card hasn’t been charged. Please choose another time.", {
      refreshTimes: true,
    });
  }

  // Step 2: charge the card.
  return chargeHeld(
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
    date,
    token,
    async (tx) => {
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
        manageUrl: `${input.origin}/order/${held.code}#k=${token}`,
      };
      const message = confirmationEmail(mail, settings.cancelCutoffMinutes);
      await queueOrderEmail(tx, { to: email, ...message, orderId: held.id });
      await logActivity(tx, `customer ${name}`, "placed an online order", held.id);
    },
  );
}

// Ordering from a phone inside the restaurant

export interface InPersonOrderInput {
  expectedTotalCents?: unknown;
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
  if (!hours || current.minutes < hours.open || current.minutes + settings.inPersonLeadMinutes >= hours.close) {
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
  checkQuotedTotal(input.expectedTotalCents, subtotal + tip);
  const key = idempotencyKey(input.idempotencyKey);
  const stored = storedKey(key);
  const token = manageToken(key);
  const mode = paymentMode(current.practice);
  const kind = input.mode;
  const who = kind === "dineIn" ? `ordered from table ${table}` : "ordered at the counter";

  const checkoutHash = hashToken(JSON.stringify({ kind, date: current.date, table, payNow, items, name, email, subtotal, tip }));
  const before = resume(await earlierOrder(sql, stored), token, checkoutHash, current);
  if (before.placed) return before.placed;

  // An order paid on the phone is held off the board until the card is charged.
  let held = before.held;
  if (!held) {
    const time = inPersonTime(current.minutes, timingFor(settings, current.date));
    const code = await newOrderCode(sql);
    const id = await sql.begin(async (tx: Tx) => {
      const locked = await lockService(tx, current.date);
      const live = inPersonOrdering(locked.settings, locked.current, kind);
      if (!live.open || live.payOnPhone !== payNow || locked.current.date !== current.date ||
          time !== inPersonTime(locked.current.minutes, timingFor(locked.settings, current.date))) {
        throw new ApiError(409, "The time or payment option changed. Please review your order and try again.");
      }
      if (!(await tableKeyRight(tx, table ?? COUNTER, input.tableKey))) throw new ApiError(403, scanAgain);
      checked(input.items, "inPerson", locked.settings);
      const [row] = await tx<{ id: string }[]>`
        insert into orders (code, service_date, kind, source, time_min, name, email, table_code, to_go, status,
                            subtotal_cents, tip_cents, total_cents, customer_id, manage_token_hash, idempotency_key, checkout_hash)
        values (${code}, ${current.date}, ${kind}, 'online', ${time}, ${name}, ${email ?? null},
                ${kind === "dineIn" ? table! : "counter"}, ${kind === "walkIn"}, ${payNow ? "pending" : "open"},
                ${subtotal}, ${tip}, ${subtotal + tip}, ${input.customerId ?? null}, ${hashToken(token)}, ${stored}, ${checkoutHash})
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

  const { id, code, time } = held;
  return chargeHeld(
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
    current.date,
    token,
    async (tx) => {
      if (email) {
        const message = confirmationEmail(
          { id, code, date: current.date, time, name, email, items, subtotal, tip, total: subtotal + tip, kind, table, manageUrl: `${input.origin}/order/${code}#k=${token}` },
          settings.cancelCutoffMinutes,
        );
        await queueOrderEmail(tx, { to: email, ...message, orderId: id });
      }
      await logActivity(tx, `customer ${name}`, who, id);
    },
  );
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

export async function listCustomerOrders(sql: Db, customerId: string, at?: Now): Promise<CustomerOrder[]> {
  const current = at ?? await clockNow(sql);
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

type RefundRequest =
  | { cancel: "customer" | "staff"; actor: string; expected?: string }
  | { cancel: false; actor: string; amountCents: number };

/**
 * Cancellations and partial refunds share one claim. The order stays on
 * the board and counts against capacity until the refund is accepted.
 * Never hold a database lock or connection open while contacting Square.
 */
async function applyRefund(sql: Sql, seen: OrderRow, request: RefundRequest): Promise<void> {
  const cancel = Boolean(request.cancel);
  const customer = request.cancel === "customer";
  const amountCents = request.cancel === false
    ? request.amountCents
    : seen.paid && seen.square_payment_id ? seen.total_cents - seen.refunded_cents : 0;

  const { row, order, mode, until } = await sql.begin(async (tx: Tx) => {
    // Same lock order as kitchen changes. A stamp or a time change between
    // opening the order and pressing Cancel must be checked again here.
    const { current, settings } = await lockService(tx, seen.service_date);
    const [locked] = await tx<{ pending_refund_cents: number | null; pending_refund_cancel: boolean | null }[]>`
      select pending_refund_cents, pending_refund_cancel from orders
      where id = ${seen.id} and status <> 'pending' and status = ${seen.status}
        and service_date = ${seen.service_date} and paid = ${seen.paid}
        and total_cents = ${seen.total_cents} and refunded_cents = ${seen.refunded_cents}
        and (payment_claim_until is null or payment_claim_until <= now())
      for update`;
    if (!locked) throw new ApiError(409, "This order is being updated or has changed. Please check it again.");
    if (locked.pending_refund_cents !== null && (locked.pending_refund_cents !== amountCents || locked.pending_refund_cancel !== cancel)) {
      throw new ApiError(502, customer
        ? "An earlier refund is still being checked. Please call us at (609) 368-6224."
        : "We couldn't confirm an earlier refund. Retry that same refund or check it in Square before making another change.");
    }
    const { row, order } = await findOrder(tx, seen.id);
    if (request.cancel === "staff" && request.expected !== undefined && revision(order) !== request.expected) {
      throw new ApiError(409, "Someone changed this order. Close and reopen it before canceling.");
    }
    if (customer && !canCancelOnline(row, order, current, settings)) {
      throw new ApiError(409, "It is too close to your pickup time to cancel online. Please call us at (609) 368-6224.");
    }
    const mode = paymentMode(current.practice);
    if (row.payment_method === "card" && row.total_cents > row.refunded_cents &&
        (!row.square_payment_id || (mode !== "square" && mode !== "square-sandbox"))) {
      throw new ApiError(503, customer
        ? "We can’t refund your card right now. Please call us at (609) 368-6224."
        : "We can’t refund this order right now. Please check the payment in Square.");
    }
    // The refund request times out in twenty seconds. A crash mustn't lock
    // the kitchen out of an order indefinitely.
    const [claim] = await tx<{ payment_claim_until: Date }[]>`
      update orders set payment_claim_until = now() + interval '1 minute',
        pending_refund_cents = ${amountCents || null}, pending_refund_cancel = ${amountCents ? cancel : null}
      where id = ${row.id} returning payment_claim_until`;
    return { row, order, mode, until: claim.payment_claim_until };
  });

  try {
    if (amountCents > 0 && row.square_payment_id) {
      await refund(mode, {
        paymentId: row.square_payment_id,
        amountCents,
        idempotencyKey: `refund-${row.code}-${row.refunded_cents}`,
        // Identical on retries, including when an admin helps a customer.
        reason: cancel ? "Order canceled" : "Refund by staff",
      });
    }
    await sql.begin(async (tx: Tx) => {
      await tx`select 1 from day_state where service_date = ${row.service_date} for update`;
      const cancelledAt = cancel ? (await clockNow(tx)).instant : null;
      const [recorded] = await tx`
        update orders set refunded_cents = refunded_cents + ${amountCents},
          status = ${cancel ? "cancelled" : row.status},
          cancelled_at = case when ${cancel} then coalesce(cancelled_at, ${cancelledAt}::timestamptz) else cancelled_at end,
          payment_claim_until = null, pending_refund_cents = null, pending_refund_cancel = null, updated_at = now()
        where id = ${row.id} and payment_claim_until = ${until} and refunded_cents = ${row.refunded_cents} returning id`;
      if (!recorded) throw new ApiError(409, "This order has changed. Please check it again.");
      if (!cancel) {
        await logActivity(tx, request.actor, "refunded", row.id, { amountCents });
        return;
      }
      if (row.email && row.source === "online" && row.note !== "practice") {
        const message = cancelledEmail(emailOrder(row, order), amountCents, Boolean(row.paid && row.square_payment_id));
        await queueOrderEmail(tx, { to: row.email, ...message, orderId: row.id });
      }
      await logActivity(tx, request.actor, customer ? "canceled online" : "canceled an order", row.id, { refunded: amountCents });
    });
  } catch (error) {
    // A timeout may mean the money went back. Retain the amount and action
    // so a retry uses the same request and Square idempotency key.
    await sql`update orders set payment_claim_until = null where id = ${row.id} and payment_claim_until = ${until}`;
    if (error instanceof ApiError && error.status === 409) throw error;
    await logActivity(sql, request.actor, cancel ? "could not confirm a cancellation" : "could not confirm a refund", row.id, { amountCents, error: String(error) });
    if (customer) throw new ApiError(502, "We couldn't confirm your refund, so your order has not been canceled. Please try again in a minute, or call us at (609) 368-6224.");
    if (error instanceof ApiError && error.status === 503) throw error;
    if (cancel) throw new ApiError(502, "We couldn't confirm the cancellation. Check Square. If the refund did not go through, try again.");
    throw new ApiError(502, "We couldn't confirm the refund. Retry the same amount or check it in Square.");
  }
}

export async function cancelByCustomer(sql: Sql, code: string, access: { token?: string; customerId?: string }): Promise<CustomerOrder> {
  const found = await orderForCustomer(sql, code, access);
  if (found.row.status !== "cancelled") {
    await applyRefund(sql, found.row, { cancel: "customer", actor: `customer ${found.row.name ?? ""}` });
  }
  return getCustomerOrder(sql, code, access);
}

// Staff

export interface Actor {
  name: string;
  id?: string;
  role: "employee" | "manager" | "admin";
}

interface StaffInput {
  text: string;
  actor: Actor;
  mode?: StaffMode;
  date?: string;
  expectedTime?: number;
  override?: boolean;
  requestId?: string;
  revision?: string;
}

function readStaffOrder(text: string, mode: StaffMode, existing?: BoardOrder) {
  const rawText = entryLines(String(text ?? ""));
  if (rawText.length > 2000) throw bad("That is too long for one order.");
  const parsed = parseOrder(rawText);
  if (parsed.problems.length) throw bad(parsed.problems[0]);
  if (!parsed.items.length) throw bad("Type at least one item, like P pep 630 Smith.");
  const kind = existing?.source === "online" ? existing.kind : staffKind(parsed, mode);
  if (existing?.kind === "pickup" && kind === "walkIn") throw bad("Keep the pickup name when editing this ticket.");
  if (kind === "pickup" && !parsed.name && existing?.source !== "online") throw bad("Add a name for pickup, or choose Walk-in.");
  if (kind !== "pickup" && parsed.time !== undefined) throw bad("Remove the pickup time for a table or walk-in.");
  if (existing?.source === "online" && parsed.table && parsed.table !== existing.table) throw bad("Check the table. This order belongs to another table.");
  const lines = boardLines(parsed.items);
  // Online notes, including numbers, slashes and names like Tom, must never run through the parser.
  if (existing?.source === "online") {
    const originals = existing.items.slice();
    for (const line of lines) {
      const index = originals.findIndex(old => toShorthand({ ...old.item, notes: [] }) === line.text);
      if (index < 0) continue;
      const [old] = originals.splice(index, 1);
      Object.assign(line, boardLines([old.item])[0]);
    }
    if (originals.some(old => old.item.notes.length)) {
      throw bad("A changed item has a customer note. Keep that line and check the instructions with the kitchen before replacing it.");
    }
  }
  const subtotal = lines.reduce((sum, line) => sum + line.price, 0);
  return {
    kind, time: parsed.time ?? existing?.time, phone: parsed.phone ?? null,
    name: parsed.name ?? null, table: parsed.table ?? (kind === "walkIn" ? "counter" : null),
    toGo: parsed.toGo || kind === "walkIn", paid: parsed.paid,
    subtotal, total: parsed.amountTyped ?? subtotal,
    amountTyped: parsed.amountTyped ?? null, unsure: parsed.price.unsure && parsed.amountTyped === undefined,
    lines, rawText,
  };
}

async function checkStaffTime(tx: Tx, date: string, current: Now, settings: Settings, input: StaffInput,
  kind: OrderKind, pies: number, requested?: number, previous?: BoardOrder) {
  const moved = !previous || requested !== previous.time || previous.kind !== kind;
  if (!moved && previous && pies <= pieCount(previous.items.map(i => i.item))) return previous.time;
  // A quantity change on an existing ticket doesn't reset its original lead.
  const timing = timingFor(settings, date);
  const entries = (await capacityRows(tx, date)).filter(row => row.id !== previous?.id).map(toEntry);
  if (!moved && previous && kind !== "pickup") return previous.time;
  const quote = staffQuote({
    date, now: current, hours: hoursOn(settings, date), window: pickupWindow(settings, date),
    timing: moved ? timing : { ...timing, pickupLeadMinutes: 0 },
  }, entries, kind, pies, requested);
  if (quote.time === undefined) throw new ApiError(409, quote.problem ?? "Check the pickup time.", { alternative: quote.alternative });
  if (quote.override && !input.override) throw new ApiError(409, quote.override, { override: true, alternative: quote.alternative });
  if (input.expectedTime !== undefined && input.expectedTime !== quote.time) {
    throw new ApiError(409, `The next time changed to ${formatTime(quote.time)}. Check it and press Add again.`, { alternative: quote.time });
  }
  return quote.time;
}

/** An unacknowledged submission may be retried with the same key, even after the clock advances. */
export async function createStaffOrder(sql: Sql, input: StaffInput): Promise<BoardOrder> {
  const date = input.date ?? (await clockNow(sql)).date;
  if (!isDay(date)) throw bad("That day does not look right.");
  const mode = input.mode ?? "auto";
  const fields = readStaffOrder(input.text, mode);
  const key = input.requestId ? hashToken("staff:" + idempotencyKey(input.requestId)) : null;
  const digest = key && hashToken(JSON.stringify([date, fields.rawText, mode, input.actor.id]));
  const id = await sql.begin(async (tx: Tx) => {
    const { current, settings } = await lockService(tx, date);
    if (key) {
      const [saved] = await tx`select id, checkout_hash from orders where idempotency_key = ${key}`;
      if (saved) {
        if (saved.checkout_hash !== digest) throw new ApiError(409, "That order was already entered. Check the board.");
        return saved.id as string;
      }
    }
    const time = await checkStaffTime(tx, date, current, settings, input, fields.kind,
      fields.lines.reduce((n, line) => n + line.pies, 0), fields.time);
    const code = await newOrderCode(tx);
    const [row] = await tx<{ id: string }[]>`
      insert into orders (code, service_date, kind, source, time_min, name, table_code, to_go, status, paid, payment_method,
                          subtotal_cents, total_cents, amount_typed_cents, price_unsure, raw_text, created_by, phone, idempotency_key, checkout_hash)
      values (${code}, ${date}, ${fields.kind}, 'staff', ${time}, ${fields.name}, ${fields.table}, ${fields.toGo}, 'open',
              ${fields.paid}, ${fields.paid ? "register" : null}, ${fields.subtotal}, ${fields.total}, ${fields.amountTyped},
              ${fields.unsure}, ${fields.rawText}, ${input.actor.id ?? null}, ${fields.phone}, ${key}, ${digest})
      returning id`;
    await insertItems(tx, row.id, fields.lines);
    await logActivity(tx, input.actor.name, "added an order", row.id, { kind: fields.kind, time, requested: fields.time, override: !!input.override });
    return row.id;
  });
  return (await findOrder(sql, id)).order;
}

/** The shorthand that would recreate an order, for the edit box. */
export function shorthandFor(order: BoardOrder): string {
  if (order.source === "online") {
    const lines = order.items.map(line => toShorthand({ ...line.item, notes: [] }));
    if (order.kind === "pickup") lines.push(formatTime(order.time));
    return lines.join("\n");
  }
  if (order.rawText) return order.rawText;
  const lines = order.items.map((item) => item.text);
  const last = [order.kind === "pickup" ? formatTime(order.time) : "", order.table && order.table !== "counter" ? order.table : "", order.name ?? ""]
    .filter(Boolean)
    .join(" ");
  if (lines.length > 0 && last) lines[lines.length - 1] += ` ${last}`;
  return lines.join("\n");
}

/** A changed line has a new id, even when saved in the same millisecond. */
function revision(order: BoardOrder) {
  return hashToken(JSON.stringify([order.status, order.time, order.paid, order.refunded, order.items.map(i => [i.id, i.stage])]));
}

async function lockTicket(tx: Tx, id: string, expected?: string) {
  const [row] = await tx`select service_date::text as date from orders where id = ${id}`;
  if (!row) throw new ApiError(404, "That order could not be found.");
  const locked = await lockService(tx, row.date);
  const [editable] = await tx`select id from orders where id = ${id} and status in ('open','done')
    and pending_refund_cents is null and (payment_claim_until is null or payment_claim_until <= now()) for update`;
  if (!editable) throw new ApiError(409, "This order is unavailable. Refresh the board and check its payment status.");
  const found = await findOrder(tx, id);
  if (expected !== undefined && revision(found.order) !== expected) {
    throw new ApiError(409, "Someone changed this order. Copy your changes, then close and reopen it to review.");
  }
  return { ...locked, ...found };
}

/** Replaces an order's items and details with newly typed shorthand. */
export async function editStaffOrder(sql: Sql, id: string, input: StaffInput): Promise<BoardOrder> {
  await sql.begin(async (tx: Tx) => {
    const found = await lockTicket(tx, id, input.revision);
    if (found.order.status === "done") throw bad("Bring this order back before changing it.");
    const fields = readStaffOrder(input.text, found.order.kind === "walkIn" && !parseOrder(input.text).time ? "walkIn" : "auto", found.order);
    fields.time = await checkStaffTime(tx, found.row.service_date, found.current, found.settings, input,
      fields.kind, fields.lines.reduce((n, line) => n + line.pies, 0), fields.time, found.order);
    const paidByCard = found.row.paid && found.row.payment_method !== "register";
    // Keep the IN and OUT stamps of lines that did not change.
    const old = await tx<ItemRow[]>`select * from order_items where order_id = ${id} order by position`;
    await tx`delete from order_items where order_id = ${id}`;
    await insertItems(tx, id, fields.lines, old);
    const started = old.some(line => line.stage !== "waiting");
    if (found.row.source === "online") {
      // An online order keeps its customer and kind. One already paid by card
      // keeps what was paid; one still to be paid at the register owes the new total.
      await tx`
        update orders
        set changed_after_start = changed_after_start or ${started}, time_min = ${fields.time}, raw_text = ${fields.rawText},
            subtotal_cents = ${paidByCard ? found.row.subtotal_cents : fields.subtotal},
            total_cents = ${paidByCard ? found.row.total_cents : fields.subtotal + found.row.tip_cents},
            price_unsure = ${paidByCard ? found.row.price_unsure : fields.unsure}, updated_at = now()
        where id = ${id}`;
    } else {
      await tx`
        update orders
        set changed_after_start = changed_after_start or ${started}, kind = ${fields.kind}, time_min = ${fields.time}, name = ${fields.name}, phone = ${fields.phone}, table_code = ${fields.table},
            to_go = ${fields.toGo}, subtotal_cents = ${fields.subtotal},
            total_cents = ${paidByCard ? found.row.total_cents : fields.total}, amount_typed_cents = ${fields.amountTyped},
            price_unsure = ${fields.unsure}, raw_text = ${fields.rawText},
            paid = ${found.row.paid || fields.paid},
            payment_method = ${found.row.payment_method ?? (fields.paid ? "register" : null)}, updated_at = now()
        where id = ${id}`;
    }
    await logActivity(tx, input.actor.name, "changed an order", id, { before: found.order.time, after: fields.time, override: !!input.override, started });
  });
  return (await findOrder(sql, id)).order;
}

/** Stamps a pie IN or OUT, or takes a stamp back. */
export async function setItemStage(sql: Sql, itemId: string, stage: PieStage, actor: Actor, expected?: PieStage): Promise<void> {
  if (!["waiting", "in", "out"].includes(stage)) throw bad("Unknown stamp.");
  await sql.begin(async tx => {
    const [item] = await tx`select order_id from order_items where id = ${itemId} and pies > 0`;
    if (!item) throw new ApiError(404, "That line is no longer on the board.");
    const { current, order } = await lockTicket(tx, item.order_id);
    const line = order.items.find(entry => entry.id === itemId);
    if (!line || (expected !== undefined && line.stage !== expected)) throw new ApiError(409, "Someone changed this pie. Check its stamps.");
    if (line.stage === stage) return;
    const at = current.instant;
    await tx`
      update order_items set stage = ${stage},
        in_at = case when ${stage}::text = 'waiting' then null else coalesce(in_at, ${at}::timestamptz) end,
        out_at = case when ${stage}::text = 'out' then ${at}::timestamptz else null end
      where id = ${itemId}`;
    if (stage !== "out" && order.status === "done") await tx`update orders set status = 'open', done_at = null where id = ${order.id}`;
    await logActivity(tx, actor.name, stage === "waiting" ? "cleared a stamp" : `stamped ${stage.toUpperCase()}`, order.id, { itemId });
  });
}

export async function setOrderDone(sql: Sql, id: string, done: boolean, actor: Actor, expected?: string): Promise<void> {
  await sql.begin(async tx => {
    const { current } = await lockTicket(tx, id, expected);
    await tx`update orders set status = ${done ? "done" : "open"}, done_at = ${done ? current.instant : null}, updated_at = now() where id = ${id}`;
    await logActivity(tx, actor.name, done ? "marked an order done" : "reopened an order", id);
  });
}

export async function setOrderPaid(sql: Sql, id: string, paid: boolean, actor: Actor, expected?: string): Promise<void> {
  await sql.begin(async tx => {
    const { row } = await lockTicket(tx, id, expected);
    if (row.paid && row.payment_method !== "register") throw bad("This order was paid by card online.");
    await tx`update orders set paid = ${paid}, payment_method = ${paid ? "register" : null}, updated_at = now() where id = ${id}`;
    await logActivity(tx, actor.name, paid ? "marked an order paid" : "marked an order not paid", id);
  });
}

/** Move without ever reinterpreting the food or customer notes. */
export async function moveOrder(sql: Sql, id: string, time: number, actor: Actor, override = false, expected?: string): Promise<void> {
  if (!Number.isInteger(time) || time < 0 || time > 1439) throw bad("That time does not look right.");
  await sql.begin(async tx => {
    const found = await lockTicket(tx, id, expected);
    const { order } = found;
    if (order.status === "done") throw bad("Bring this order back before changing it.");
    if (order.kind !== "pickup") throw bad("Only pickups have a pickup number.");
    await checkStaffTime(tx, found.row.service_date, found.current, found.settings, { actor, override, text: "" },
      order.kind, pieCount(order.items.map(item => item.item)), time, order);
    const raw = order.rawText ? replacePickupTime(order.rawText, time) : null;
    if (raw && parseOrder(raw).time !== time) throw bad("Please edit the time in the order instead.");
    await tx`update orders set changed_after_start = changed_after_start or ${order.items.some(i => i.stage !== "waiting")}, time_min = ${time}, raw_text = ${raw}, updated_at = now() where id = ${id}`;
    await logActivity(tx, actor.name, `moved an order to ${formatTime(time)}`, id, { override });
  });
}

/**
 * Cancels an order. One paid by card online is refunded in full, which only
 * an admin may do.
 */
export async function cancelByStaff(sql: Sql, id: string, actor: Actor, expected?: string): Promise<void> {
  const found = await findOrder(sql, id);
  const owed = found.row.paid && found.row.square_payment_id ? found.row.total_cents - found.row.refunded_cents : 0;
  if (found.row.status === "cancelled" && owed <= 0) return;
  if (owed > 0 && actor.role !== "admin") {
    throw new ApiError(403, "This order was paid by card. Only an admin can cancel and refund it.");
  }
  await applyRefund(sql, found.row, { cancel: "staff", actor: actor.name, expected });
}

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
  await applyRefund(sql, found.row, { cancel: false, actor: actor.name, amountCents });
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

export async function getStaffOrder(sql: Db, id: string): Promise<BoardOrder & { date: string; email?: string; shorthand: string; revision: string }> {
  const found = await findOrder(sql, id);
  if (found.row.status === "pending") throw bad("That payment is still being checked.");
  return { ...found.order, date: found.row.service_date, email: found.row.email ?? undefined, shorthand: shorthandFor(found.order), revision: revision(found.order) };
}

/** A checkout key is private. A pending hold is never a receipt. */
export async function recoverCheckout(sql: Db, value: unknown) {
  const key = idempotencyKey(value);
  const earlier = await earlierOrder(sql, storedKey(key));
  if (!earlier) return { state: "missing" } as const;
  if (earlier.status === "pending") return { state: "pending" } as const;
  const order: PlacedOrder = {
    code: earlier.code,
    token: manageToken(key),
    date: earlier.service_date,
    time: earlier.time_min,
    movedToLaterBlock: false,
  };
  return { state: "placed", order } as const;
}

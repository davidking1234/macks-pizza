/**
 * What the order board shows. The server sends a `BoardDay`; the board and
 * the staff screens draw it.
 */

import type { OrderItem, OrderSource, PieStage } from "./order";
import type { ScheduleDay } from "./staff-schedule";
import type { BoardEntry, OrderKind } from "./pickup-times";

export interface BoardItem {
  id: string;
  /** The line as the kitchen writes it: "P ½ pep". */
  text: string;
  /** Pies this line adds to its block (0 for salads and drinks). */
  pies: number;
  price: number;
  /** True when staff should check the price. */
  unsure: boolean;
  stage: PieStage;
  /** Times of day the pie went in and came out, in minutes. */
  inAt?: number;
  outAt?: number;
  item: OrderItem;
}

export type OrderStatus = "pending" | "open" | "done" | "cancelled";
export type PaymentMethod = "card" | "practice" | "register";

export interface BoardOrder {
  id: string;
  code: string;
  kind: OrderKind;
  source: OrderSource;
  /** The pickup number, or when an in-person order is due. Minutes since midnight. */
  time: number;
  name?: string;
  phone?: string;
  table?: string;
  toGo: boolean;
  status: OrderStatus;
  paid: boolean;
  paymentMethod?: PaymentMethod;
  /** What the customer owes or paid, tip included. */
  total: number;
  tip: number;
  refunded: number;
  priceUnsure: boolean;
  note?: string;
  /** What staff typed, when the order was typed in shorthand. */
  rawText?: string;
  changedAfterStart?: boolean;
  items: BoardItem[];
  /** Seconds since 1970, to spot orders that have just arrived. */
  createdAt: number;
}

export interface BoardDay extends ScheduleDay {
  held: BoardEntry[];
  date: string;
  /** Goes up whenever anything on this day changes. */
  version: number;
  settingsVersion: string;
  now: { date: string; minutes: number; pretend: boolean };
  practice: boolean;
  /** First and last pickup block, or null when closed that day. */
  window: { firstBlock: number; lastBlock: number } | null;
  limits: { max: number; min: number };
  closedBlocks: number[];
  onlineOrdering: boolean;
  orders: BoardOrder[];
}

export const BLOCK_MINUTES = 5;

export function blockOf(time: number): number {
  return Math.floor(time / BLOCK_MINUTES) * BLOCK_MINUTES;
}

export interface BoardBlock {
  start: number;
  orders: BoardOrder[];
  pies: number;
}

/**
 * The day as a list of five-minute blocks, like the kitchen's Google Doc.
 * Every block in the pickup window is listed, plus any other block that
 * holds an order.
 */
export function boardBlocks(day: BoardDay, options: { hideDone?: boolean } = {}): BoardBlock[] {
  const blocks = new Map<number, BoardBlock>();
  const block = (start: number) => {
    let entry = blocks.get(start);
    if (!entry) blocks.set(start, (entry = { start, orders: [], pies: 0 }));
    return entry;
  };
  if (day.window) {
    for (let start = day.window.firstBlock; start <= day.window.lastBlock; start += BLOCK_MINUTES) block(start);
  }
  for (const hold of day.held) block(blockOf(hold.time)).pies += hold.pies;
  for (const order of day.orders) {
    if (order.status === "cancelled" || order.status === "pending") continue;
    const entry = block(blockOf(order.time));
    entry.pies += order.items.reduce((sum, item) => sum + item.pies, 0);
    if (!(options.hideDone && orderFinished(order))) entry.orders.push(order);
  }
  const list = [...blocks.values()].sort((a, b) => a.start - b.start);
  for (const entry of list) entry.orders.sort((a, b) => a.time - b.time || a.createdAt - b.createdAt);
  return list;
}

/** An order is finished when staff said so, or every pie is out. */
export function orderFinished(order: BoardOrder): boolean {
  if (order.status === "done") return true;
  const pies = order.items.filter((item) => item.pies > 0);
  return pies.length > 0 && pies.every((item) => item.stage === "out");
}

export function boardCounts(day: BoardDay): { waiting: number; inOven: number; out: number } {
  const counts = { waiting: 0, inOven: 0, out: 0 };
  for (const order of day.orders) {
    if (order.status !== "open" && order.status !== "done") continue;
    for (const item of order.items) {
      if (item.pies === 0) continue;
      if (item.stage === "out" || order.status === "done") counts.out += item.pies;
      else if (item.stage === "in") counts.inOven += item.pies;
      else counts.waiting += item.pies;
    }
  }
  return counts;
}

/** A paid receipt is fixed. Later edits may require a separate register adjustment. */
export function cardDifference(order: BoardOrder): number {
  if (!order.paid || order.paymentMethod === "register") return 0;
  return order.items.reduce((sum, line) => sum + line.price, 0) + order.tip - order.total;
}

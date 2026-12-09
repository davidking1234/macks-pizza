/**
 * What an order is made of. The website, the staff entry screen and the order
 * board all use these shapes, whichever way the order came in.
 *
 * Money is in cents and includes sales tax. Times are minutes since midnight,
 * restaurant local time (see `pickup-times.ts`).
 */

import type { PieBase, SizeId } from "@/data/menu";
import type { OrderKind } from "./pickup-times";

/** Where a topping goes. "left" and "right" are the two halves of a pie. */
export type Portion = "whole" | "left" | "right";

export interface PieTopping {
  /** A name from `toppings` in the menu, such as "Pepperoni". */
  name: string;
  portion: Portion;
}

/** A half made as a different pie from the other half (phone orders only). */
export interface HalfStyle {
  /** Specialty pie id, such as "white-sand". */
  specialty?: string;
  base?: PieBase;
}

export interface PieItem {
  type: "pie";
  quantity: number;
  size: SizeId;
  base: PieBase;
  /** Specialty pie id when the whole pie is a specialty. */
  specialty?: string;
  /** Set when the two halves are different pies. */
  left?: HalfStyle;
  right?: HalfStyle;
  /** Toppings added on top of the pie or specialty. */
  toppings: PieTopping[];
  /** Toppings of a specialty the customer does not want. */
  without: string[];
  /** White pies only. Left out means made the usual way, with both. */
  garlic?: boolean;
  seasoning?: boolean;
  /** Requests from `pieOptions` in the menu, such as "Well done". */
  options: string[];
  /** Anything else, word for word: "cut in 10", "quarter broc quarter mb". */
  notes: string[];
}

export interface SliceItem {
  type: "slice";
  quantity: number;
  toppings: string[];
  notes: string[];
}

/** Salads, dressing and drinks: anything sold as a plain menu item. */
export interface SimpleOrderItem {
  type: "simple";
  quantity: number;
  /** Id from `salads` or `drinks` in the menu. */
  itemId: string;
  /** Flavour or other detail, such as "Coke" for a two liter. */
  detail?: string;
  notes: string[];
}

export type OrderItem = PieItem | SliceItem | SimpleOrderItem;

export type OrderSource = "online" | "staff";

/** How far along a pie is in the kitchen. */
export type PieStage = "waiting" | "in" | "out";

export interface OrderDetails {
  kind: OrderKind;
  source: OrderSource;
  /** The pickup number, or when an in-person order is due on the board. */
  time: number;
  /** Customer name for pickup orders. */
  name?: string;
  /** "b2", "t3", "c1", "o4" or "counter". */
  table?: string;
  toGo?: boolean;
}

/** Number of pies an order adds to its five-minute block. */
export function pieCount(items: OrderItem[]): number {
  return items.reduce((sum, item) => (item.type === "pie" ? sum + item.quantity : sum), 0);
}

export function newPie(size: SizeId = "large"): PieItem {
  return { type: "pie", quantity: 1, size, base: "red", toppings: [], without: [], options: [], notes: [] };
}

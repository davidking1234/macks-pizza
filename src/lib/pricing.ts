/**
 * Prices an order from the menu in `src/data/menu.ts`.
 *
 * A price can be "unsure": the menu has no rule for it (quarters), so the
 * figure is a best guess that staff should check. Online ordering never
 * offers anything with an unsure price.
 */

import {
  basePies,
  drinks,
  extraToppingPrice,
  salads,
  slices,
  specialtyPies,
  specialtyPrice,
  type PieBase,
  type SizeId,
} from "@/data/menu";
import type { HalfStyle, OrderItem, PieItem } from "./order";

export interface Price {
  /** Cents, for the whole line (quantity included). */
  amount: number;
  /** True when the menu has no exact rule and staff should check. */
  unsure: boolean;
}

function basePrice(base: PieBase, size: SizeId): number {
  const id = base === "white" ? "white" : "traditional";
  return basePies.find((pie) => pie.id === id)!.price[size];
}

/** What one half would cost if the whole pie were made that way. */
function styleWholePrice(style: HalfStyle | undefined, pie: PieItem): number {
  if (style?.specialty) return specialtyPrice[pie.size];
  return basePrice(style?.base ?? pie.base, pie.size);
}

/** Toppings a white pie already comes with, so they are not charged. */
const includedOnWhite = new Set(["Ricotta Cheese", "Garlic"]);

function specialtyOf(id: string | undefined) {
  return id ? specialtyPies.find((pie) => pie.id === id) : undefined;
}

/** Whether the part of the pie a topping lands on is red or white. */
function baseUnder(pie: PieItem, portion: "whole" | "left" | "right"): PieBase {
  const style = portion === "left" ? pie.left : portion === "right" ? pie.right : undefined;
  // The Crest can be ordered red or white. Respect the chosen half before
  // falling back to the menu's standard recipe.
  if (style?.base) return style.base;
  if (style?.specialty) return specialtyOf(style.specialty)?.base ?? pie.base;
  return pie.base;
}

export function pricePie(pie: PieItem): Price {
  let unsure = false;
  let each: number;

  if (pie.left || pie.right) {
    // Two different halves: each half costs half of what that whole pie
    // would. A half special on a plain large pie is $28 plus half of the $12
    // difference, $34 (the owner's rule, December 2026).
    each = Math.round((styleWholePrice(pie.left, pie) + styleWholePrice(pie.right, pie)) / 2);
  } else if (pie.specialty) {
    each = specialtyPrice[pie.size];
  } else {
    each = basePrice(pie.base, pie.size);
  }

  const charge = extraToppingPrice[pie.size];
  for (const topping of pie.toppings) {
    if (baseUnder(pie, topping.portion) === "white" && includedOnWhite.has(topping.name)) continue;
    each += topping.portion === "whole" ? charge.whole : charge.half;
  }

  if (pie.notes.some((note) => /quarter/i.test(note))) unsure = true;

  return { amount: each * pie.quantity, unsure };
}

export function priceItem(item: OrderItem): Price {
  if (item.type === "pie") return pricePie(item);
  if (item.type === "slice") {
    const each = slices[0].price + item.toppings.length * extraToppingPrice.slice.whole;
    return { amount: each * item.quantity, unsure: false };
  }
  const menuItem = [...salads, ...drinks].find((entry) => entry.id === item.itemId);
  if (!menuItem) return { amount: 0, unsure: true };
  return { amount: menuItem.price * item.quantity, unsure: false };
}

export function priceOrder(items: OrderItem[]): Price {
  return items.reduce<Price>(
    (total, item) => {
      const price = priceItem(item);
      return { amount: total.amount + price.amount, unsure: total.unsure || price.unsure };
    },
    { amount: 0, unsure: false },
  );
}

/** "$34", "$34.50" or "$8,374". */
export function formatMoney(cents: number): string {
  const dollars = cents / 100;
  const digits = Number.isInteger(dollars) ? 0 : 2;
  return `$${dollars.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

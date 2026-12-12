/**
 * Checks an order sent by a customer's phone or computer before it is priced
 * and saved. Nothing a browser sends is trusted: every item is rebuilt here
 * from the menu, and anything the menu does not offer is refused.
 */

import { drinks, pieOptions, salads, sizes, specialtyPies, toppings, type PieBase, type SizeId } from "@/data/menu";
import { pieCount, type HalfStyle, type OrderItem, type PieItem, type PieTopping, type Portion } from "./order";
import type { Settings } from "./settings";

/** A problem with an order, worded for the customer. */
export class OrderProblem extends Error {}

/** "pickup" is ordering ahead online. "inPerson" is a phone at a table or the counter. */
export type OrderingMode = "pickup" | "inPerson";

/** Requests a customer may tick online. "Extra cheese" is a paid topping, not a request. */
export const onlineOptions = {
  red: pieOptions.redOnly.filter((option) => option !== "Extra cheese"),
  white: pieOptions.whiteOnly.filter((option) => option !== "No garlic" && option !== "No seasoning"),
  cooking: [...pieOptions.cooking],
  cutting: [...pieOptions.cutting],
};
const allOptions = new Set<string>([...onlineOptions.red, ...onlineOptions.white, ...onlineOptions.cooking, ...onlineOptions.cutting]);

export const sodaFlavours = ["Coke", "Diet Coke", "Sprite"];
const MAX_NOTE = 80;
const MAX_LINES = 30;
/** The most one phone order inside the restaurant may hold. */
const MAX_IN_PERSON_PIES = 12;
const MAX_IN_PERSON_ITEMS = 40;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new OrderProblem("Part of the order could not be read.");
  return value as Record<string, unknown>;
}

function quantity(value: unknown): number {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new OrderProblem("Please choose a quantity between 1 and 20.");
  return count;
}

function notes(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new OrderProblem("Part of the order could not be read.");
  return value
    .map((note) => String(note).replace(/[\r\n]+/g, " ").trim())
    .filter((note) => note !== "")
    .slice(0, 1)
    .map((note) => {
      if (note.length > MAX_NOTE) throw new OrderProblem(`Notes can be up to ${MAX_NOTE} characters.`);
      // Quarters and prices are worked out on the phone, not online.
      if (/quarter/i.test(note)) throw new OrderProblem("Quarter toppings need a phone call so we can price them. Please call us.");
      return note;
    });
}

function halfStyle(value: unknown, soldOut: Set<string>): HalfStyle | undefined {
  if (value === undefined || value === null) return undefined;
  const input = record(value);
  const style: HalfStyle = {};
  if (input.specialty !== undefined) {
    const pie = specialtyPies.find((entry) => entry.id === input.specialty);
    if (!pie) throw new OrderProblem("One of the pies is not on the menu.");
    if (soldOut.has(pie.id)) throw new OrderProblem(`Sorry, ${pie.name} is sold out today.`);
    style.specialty = pie.id;
    style.base = pie.base;
  } else if (input.base === "white" || input.base === "red") {
    style.base = input.base;
  }
  return style.specialty || style.base ? style : undefined;
}

/**
 * Selling out of a topping also affects a special that normally comes with it.
 * Only an explicit exclusion can take it off. Extras still count on their own.
 */
export function soldOutIngredient(pie: PieItem, soldOut: Set<string>): string | undefined {
  if (!soldOut.size) return;
  for (const topping of pie.toppings) if (soldOut.has(topping.name)) return topping.name;
  const styles = pie.left || pie.right ? [pie.left, pie.right] : [pie];
  for (const style of styles) {
    const special = specialtyPies.find((entry) => entry.id === style?.specialty);
    if (special) {
      const missing = special.toppings.find((name) => soldOut.has(name) && !pie.without.includes(name));
      if (missing) return missing;
    } else if ((style?.base ?? pie.base) === "white") {
      if (soldOut.has("Garlic") && pie.garlic !== false) return "Garlic";
      if (soldOut.has("Ricotta Cheese") && !pie.options.includes("No ricotta")) return "Ricotta Cheese";
      if (soldOut.has("Extra Cheese")) return "Extra Cheese";
    }
  }
  if (pie.options.includes("Extra ricotta") && soldOut.has("Ricotta Cheese")) return "Ricotta Cheese";
  if (pie.options.includes("Extra garlic") && soldOut.has("Garlic")) return "Garlic";
}

function cleanPie(input: Record<string, unknown>, soldOut: Set<string>): PieItem {
  const size = input.size as SizeId;
  const sizeInfo = sizes.find((entry) => entry.id === size);
  if (!sizeInfo) throw new OrderProblem("Please choose a size for each pie.");
  if (soldOut.has(size)) throw new OrderProblem(`Sorry, ${sizeInfo.name} is sold out today.`);

  const left = halfStyle(input.left, soldOut);
  const right = halfStyle(input.right, soldOut);
  let base: PieBase = input.base === "white" ? "white" : "red";
  let specialty: string | undefined;
  if (!left && !right && input.specialty !== undefined) {
    const pie = specialtyPies.find((entry) => entry.id === input.specialty);
    if (!pie) throw new OrderProblem("One of the pies is not on the menu.");
    if (soldOut.has(pie.id)) throw new OrderProblem(`Sorry, ${pie.name} is sold out today.`);
    specialty = pie.id;
    // The Crest can be made white; the others follow the menu.
    if (pie.id !== "crest") base = pie.base;
  }

  // A white base makes some whole toppings free. Derive it from both halves,
  // just as the builder does, even if the submitted whole-pie base says white.
  if (left || right) base = (left?.base ?? base) === "white" && (right?.base ?? base) === "white" ? "white" : "red";

  const seen = new Set<string>();
  const pieToppings: PieTopping[] = [];
  if (input.toppings !== undefined && !Array.isArray(input.toppings)) throw new OrderProblem("Part of the order could not be read.");
  for (const entry of (input.toppings as unknown[] | undefined) ?? []) {
    const topping = record(entry);
    const name = String(topping.name);
    const portion = topping.portion as Portion;
    if (!toppings.includes(name)) throw new OrderProblem("One of the toppings is not on the menu.");
    if (portion !== "whole" && portion !== "left" && portion !== "right") throw new OrderProblem("Part of the order could not be read.");
    if (seen.has(name)) throw new OrderProblem(`${name} is on a pie twice. Please choose whole, left or right.`);
    seen.add(name);
    pieToppings.push({ name, portion });
  }
  if (pieToppings.length > 12) throw new OrderProblem("That is more toppings than a pie can hold. Please call us.");

  const included = new Set<string>();
  for (const id of [specialty, left?.specialty, right?.specialty]) {
    for (const name of specialtyPies.find((entry) => entry.id === id)?.toppings ?? []) included.add(name);
  }
  if (input.without !== undefined && !Array.isArray(input.without)) throw new OrderProblem("Part of the order could not be read.");
  const without = [...new Set(((input.without as unknown[] | undefined) ?? []).map(String))];
  for (const name of without) {
    if (!included.has(name)) throw new OrderProblem("Part of the order could not be read.");
  }

  if (input.options !== undefined && !Array.isArray(input.options)) throw new OrderProblem("Part of the order could not be read.");
  const options = [...new Set(((input.options as unknown[] | undefined) ?? []).map(String))];
  for (const option of options) {
    if (!allOptions.has(option)) throw new OrderProblem("One of the requests is not available online. Please call us.");
  }

  const pie: PieItem = {
    type: "pie",
    quantity: quantity(input.quantity ?? 1),
    size,
    base,
    toppings: pieToppings,
    without,
    options,
    notes: notes(input.notes),
  };
  if (specialty) pie.specialty = specialty;
  if (left) pie.left = left;
  if (right) pie.right = right;
  if (input.garlic === false) pie.garlic = false;
  if (input.seasoning === false) pie.seasoning = false;
  const unavailable = soldOutIngredient(pie, soldOut);
  if (unavailable) throw new OrderProblem(`Sold out today – ${unavailable}. Please change this pie or remove it.`);
  return pie;
}

/**
 * The order as the menu understands it, or an OrderProblem saying what is
 * wrong in words the customer can act on.
 */
export function checkItems(input: unknown, mode: OrderingMode, settings: Settings): OrderItem[] {
  if (!Array.isArray(input) || input.length === 0) throw new OrderProblem("Your order is empty.");
  if (input.length > MAX_LINES) throw new OrderProblem("That is a big order. Please call us so we can get it right.");
  const soldOut = new Set(settings.soldOut);

  const items: OrderItem[] = input.map((entry) => {
    const item = record(entry);
    if (item.type === "pie") return cleanPie(item, soldOut);

    if (item.type === "slice") {
      if (mode !== "inPerson") throw new OrderProblem("Slices are sold in the restaurant only.");
      if (soldOut.has("slice")) throw new OrderProblem("Sorry, slices are sold out right now.");
      const names = Array.isArray(item.toppings) ? item.toppings.map(String) : [];
      for (const name of names) {
        if (!toppings.includes(name)) throw new OrderProblem("One of the toppings is not on the menu.");
        if (soldOut.has(name)) throw new OrderProblem(`Sorry, ${name} is sold out today.`);
      }
      return { type: "slice", quantity: quantity(item.quantity ?? 1), toppings: [...new Set(names)], notes: notes(item.notes) };
    }

    if (item.type === "simple") {
      const menuItem = [...salads, ...drinks].find((candidate) => candidate.id === item.itemId);
      if (!menuItem) throw new OrderProblem("Something in the order is not on the menu.");
      if (menuItem.inStoreOnly && mode !== "inPerson") throw new OrderProblem(`${menuItem.name} is sold in the restaurant only.`);
      if (soldOut.has(menuItem.id)) throw new OrderProblem(`Sorry, ${menuItem.name} is sold out today.`);
      const simple: OrderItem = { type: "simple", quantity: quantity(item.quantity ?? 1), itemId: menuItem.id, notes: notes(item.notes) };
      if (menuItem.id === "two-liter") {
        if (!sodaFlavours.includes(String(item.detail))) throw new OrderProblem("Please choose Coke, Diet Coke or Sprite.");
        simple.detail = String(item.detail);
      }
      return simple;
    }

    throw new OrderProblem("Part of the order could not be read.");
  });

  if (mode === "inPerson") {
    // A table shares a few pies; anything bigger is a mistake or mischief.
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    if (pieCount(items) > MAX_IN_PERSON_PIES || count > MAX_IN_PERSON_ITEMS) {
      throw new OrderProblem("That is a big order to send from a phone. Please order with our staff.");
    }
  }
  if (mode === "pickup" && pieCount(items) > settings.maxPiesPerOnlineOrder) {
    throw new OrderProblem(
      `Online orders can have up to ${settings.maxPiesPerOnlineOrder} pies. For a bigger order please call us at (609) 368-6224.`,
    );
  }
  return items;
}

/** True when an order includes a gluten free pie, so the notice is shown. */
export function hasGlutenFree(items: OrderItem[]): boolean {
  return items.some((item) => item.type === "pie" && item.size === "glutenFree");
}

/** The gluten free notice, short enough for one line on the menu. */
export const glutenFreeNotice =
  "Made in a kitchen that uses wheat flour. We cannot guarantee it is gluten free or safe for celiac disease.";

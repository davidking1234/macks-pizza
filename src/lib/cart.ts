/**
 * The customer's cart and the pie they are building, as plain functions the
 * ordering pages share. Nothing here talks to the server: the server checks
 * and prices every order again when it is placed.
 */

import { basePies, specialtyPies, specialtyPrice, type PieBase, type SizeId } from "@/data/menu";
import { itemDetails } from "./describe";
import { checkItems, onlineOptions, OrderProblem, type OrderingMode } from "./order-check";
import { pieCount, type HalfStyle, type OrderItem, type PieItem, type Portion } from "./order";
import { priceItem } from "./pricing";
import { defaultSettings } from "./settings";

// The cart

export interface CartLine {
  /** Made in the browser, only to tell lines apart. */
  id: string;
  item: OrderItem;
}

/** Random letters and digits, safe in a web address. */
function randomText(length: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export function newLineId(): string {
  return randomText(10);
}

/**
 * One key per checkout attempt, so a double tap or a retry after a dropped
 * connection can never order twice.
 */
export function newOrderKey(): string {
  return randomText(32);
}

/**
 * The item as the menu understands it, or the reason it cannot be ordered,
 * worded for the customer. Uses the same check as the server.
 */
export function checkItem(item: unknown, mode: OrderingMode, soldOut: string[] = []): { item?: OrderItem; problem?: string } {
  try {
    const settings = { ...defaultSettings, soldOut, maxPiesPerOnlineOrder: Number.MAX_SAFE_INTEGER };
    return { item: checkItems([item], mode, settings)[0] };
  } catch (error) {
    return { problem: error instanceof OrderProblem ? error.message : "Part of the order could not be read." };
  }
}

/** Reads a cart saved in the browser. Anything that cannot be read is dropped. */
export function readCart(saved: string | null, mode: OrderingMode): CartLine[] {
  if (!saved) return [];
  let data: unknown;
  try {
    data = JSON.parse(saved);
  } catch {
    return [];
  }
  const lines = (data as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(lines)) return [];
  const cart: CartLine[] = [];
  for (const line of lines as { id?: unknown; item?: unknown }[]) {
    const { item } = checkItem(line?.item, mode);
    if (item) cart.push({ id: typeof line.id === "string" && line.id ? line.id : newLineId(), item });
  }
  return cart;
}

export function writeCart(lines: CartLine[]): string {
  return JSON.stringify({ version: 1, lines });
}

export function cartItems(lines: CartLine[]): OrderItem[] {
  return lines.map((line) => line.item);
}

/** Cents, tax included. */
export function cartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + priceItem(line.item).amount, 0);
}

export function cartPies(lines: CartLine[], exceptLineId?: string): number {
  return pieCount(lines.filter((line) => line.id !== exceptLineId).map((line) => line.item));
}

/** How many things are in the cart, counting quantities. */
export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.item.quantity, 0);
}

export function addLine(lines: CartLine[], item: OrderItem): CartLine[] {
  return [...lines, { id: newLineId(), item }];
}

export function replaceLine(lines: CartLine[], id: string, item: OrderItem): CartLine[] {
  return lines.map((line) => (line.id === id ? { id, item } : line));
}

export function removeLine(lines: CartLine[], id: string): CartLine[] {
  return lines.filter((line) => line.id !== id);
}

export function setLineQuantity(lines: CartLine[], id: string, quantity: number): CartLine[] {
  if (quantity < 1) return removeLine(lines, id);
  return lines.map((line) => (line.id === id ? { id, item: { ...line.item, quantity: Math.min(quantity, 20) } } : line));
}

/**
 * Puts identical items together: the kitchen keeps one line per pie, so an
 * order of two of the same pie comes back as two lines.
 */
export function groupSame<Entry extends { item: OrderItem; price?: number }>(entries: Entry[]): Entry[] {
  const groups = new Map<string, Entry>();
  for (const entry of entries) {
    const key = JSON.stringify({ ...entry.item, quantity: 0 });
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { ...entry, item: { ...entry.item } });
      continue;
    }
    group.item.quantity += entry.item.quantity;
    if (group.price !== undefined && entry.price !== undefined) group.price += entry.price;
  }
  return [...groups.values()];
}

/**
 * Items from an earlier order that can still be ordered now. Anything sold
 * out, no longer on the menu or only sold in the restaurant is left out, and
 * pies past the online limit are trimmed.
 */
export function orderAgain(
  items: unknown[],
  mode: OrderingMode,
  soldOut: string[],
  maxPies: number | null,
): { lines: CartLine[]; skipped: number } {
  const lines: CartLine[] = [];
  let skipped = 0;
  let pies = 0;
  // Check each item as it was, then put identical ones back together.
  const checked: { item: OrderItem }[] = [];
  for (const entry of items) {
    const { item } = checkItem(entry, mode, soldOut);
    if (item) checked.push({ item });
    else skipped += 1;
  }
  for (const { item } of groupSame(checked)) {
    item.quantity = Math.min(item.quantity, 20);
    if (item.type === "pie" && maxPies !== null) {
      const room = maxPies - pies;
      if (room <= 0) {
        skipped += 1;
        continue;
      }
      if (item.quantity > room) {
        item.quantity = room;
        skipped += 1;
      }
      pies += item.quantity;
    }
    lines.push({ id: newLineId(), item });
  }
  return { lines, skipped };
}

/** The details of an item as one line for the cart: "First half: Onions · Well done · “ring the bell”". */
export function detailsLine(item: OrderItem): string {
  return itemDetails(item)
    .map((detail) => detail.replace(/^"(.*)"$/, "\u201c$1\u201d"))
    .join(" \u00b7 ");
}

// Building a pie

/** "traditional", "white" or a specialty pie id. */
export type StyleId = string;

function specialtyOf(id: string | undefined) {
  return id ? specialtyPies.find((pie) => pie.id === id) : undefined;
}

function halfFor(style: StyleId): HalfStyle {
  const specialty = specialtyOf(style);
  if (specialty) return { specialty: specialty.id, base: specialty.base };
  return { base: style === "white" ? "white" : "red" };
}

function styleOfHalf(half: HalfStyle | undefined, pie: PieItem): StyleId {
  if (half?.specialty) return half.specialty;
  return (half?.base ?? pie.base) === "white" ? "white" : "traditional";
}

export function hasHalves(pie: PieItem): boolean {
  return Boolean(pie.left || pie.right);
}

/** The style of a pie made one way all over. */
export function wholeStyle(pie: PieItem): StyleId {
  return pie.specialty ?? (pie.base === "white" ? "white" : "traditional");
}

export function halfStyles(pie: PieItem): { left: StyleId; right: StyleId } {
  return { left: styleOfHalf(pie.left, pie), right: styleOfHalf(pie.right, pie) };
}

function baseOfStyle(style: StyleId): PieBase {
  return specialtyOf(style)?.base ?? (style === "white" ? "white" : "red");
}

/** What a pie of this style costs with nothing added. */
export function stylePrice(style: StyleId, size: SizeId): number {
  if (specialtyOf(style)) return specialtyPrice[size];
  return basePies.find((pie) => pie.id === (style === "white" ? "white" : "traditional"))!.price[size];
}

/** Which kinds of pie this one is made of: both for a red half and a white half. */
export function pieBases(pie: PieItem): { red: boolean; white: boolean } {
  if (!hasHalves(pie)) return { red: pie.base === "red", white: pie.base === "white" };
  const bases = [pie.left, pie.right].map((half) => specialtyOf(half?.specialty)?.base ?? half?.base ?? pie.base);
  return { red: bases.includes("red"), white: bases.includes("white") };
}

/** Toppings the pie comes with because of its specialty, each listed once. */
export function includedToppings(pie: PieItem): string[] {
  const ids = hasHalves(pie) ? [pie.left?.specialty, pie.right?.specialty] : [pie.specialty];
  const names: string[] = [];
  for (const id of ids) {
    for (const name of specialtyOf(id)?.toppings ?? []) if (!names.includes(name)) names.push(name);
  }
  return names;
}

/**
 * White pies are made with garlic and seasoning. This says which of the two
 * can be left off with the `garlic` and `seasoning` switches (a specialty
 * that lists them is handled by `without` instead).
 */
export function whiteExtras(pie: PieItem): { garlic: boolean; seasoning: boolean } {
  const { white } = pieBases(pie);
  const included = includedToppings(pie);
  return { garlic: white && !included.includes("Garlic"), seasoning: white && !included.includes("Seasoning") };
}

/** The requests this pie can have, by group. */
export function requestsFor(pie: PieItem): { red: string[]; white: string[]; cooking: string[]; cutting: string[] } {
  const bases = pieBases(pie);
  const halfBaked = pie.options.includes(HALF_BAKED);
  return {
    red: bases.red ? onlineOptions.red : [],
    white: bases.white ? onlineOptions.white : [],
    cooking: onlineOptions.cooking,
    cutting: halfBaked ? [] : onlineOptions.cutting,
  };
}

const HALF_BAKED = "Half baked (not cut)";

/** Requests that cannot be asked for together. Choosing one drops the others. */
const exclusive: string[][] = [
  ["Light cheese", "No cheese"],
  ["Extra sauce", "Light sauce"],
  ["No ricotta", "Extra ricotta"],
  [...onlineOptions.cooking],
  [...onlineOptions.cutting],
  [HALF_BAKED, ...onlineOptions.cutting],
];

/** Drops anything that no longer fits after the size or kind of pie changed. */
export function tidyPie(pie: PieItem): PieItem {
  const included = includedToppings(pie);
  const requests = requestsFor(pie);
  const allowed = new Set([...requests.red, ...requests.white, ...requests.cooking, ...requests.cutting]);
  const extras = whiteExtras(pie);
  const tidy: PieItem = {
    ...pie,
    without: pie.without.filter((name) => included.includes(name)),
    options: pie.options.filter((option) => allowed.has(option)),
  };
  if (!extras.garlic || tidy.garlic !== false) delete tidy.garlic;
  if (!extras.seasoning || tidy.seasoning !== false) delete tidy.seasoning;
  if (tidy.garlic === false) tidy.options = tidy.options.filter((option) => option !== "Extra garlic");
  if (tidy.seasoning === false) tidy.options = tidy.options.filter((option) => option !== "Extra seasoning");
  return tidy;
}

/** Makes the whole pie one style: "traditional", "white" or a specialty. */
export function setWholeStyle(pie: PieItem, style: StyleId): PieItem {
  const next: PieItem = { ...pie, base: baseOfStyle(style) };
  delete next.left;
  delete next.right;
  delete next.specialty;
  const specialty = specialtyOf(style);
  if (specialty) next.specialty = specialty.id;
  return tidyPie(next);
}

/** Makes the two halves different pies. */
export function setHalfStyles(pie: PieItem, left: StyleId, right: StyleId): PieItem {
  const next: PieItem = { ...pie, left: halfFor(left), right: halfFor(right) };
  delete next.specialty;
  // Toppings on the whole pie are priced by this, so it is white only when both halves are.
  next.base = baseOfStyle(left) === "white" && baseOfStyle(right) === "white" ? "white" : "red";
  return tidyPie(next);
}

/** The Crest is the one specialty that can be made red or white. */
export function setCrestWhite(pie: PieItem, white: boolean): PieItem {
  if (pie.specialty !== "crest" || hasHalves(pie)) return pie;
  return tidyPie({ ...pie, base: white ? "white" : "red" });
}

/** Puts a topping on the whole pie or one half, or takes it off with `null`. */
export function setTopping(pie: PieItem, name: string, portion: Portion | null): PieItem {
  const others = pie.toppings.filter((topping) => topping.name !== name);
  if (portion === null) return { ...pie, toppings: others };
  const at = pie.toppings.findIndex((topping) => topping.name === name);
  if (at === -1) return { ...pie, toppings: [...others, { name, portion }] };
  return { ...pie, toppings: pie.toppings.map((topping) => (topping.name === name ? { name, portion } : topping)) };
}

export function toppingPortion(pie: PieItem, name: string): Portion | null {
  return pie.toppings.find((topping) => topping.name === name)?.portion ?? null;
}

/** What one topping adds to the price of one pie. Ricotta and garlic are free on white. */
export function toppingCost(pie: PieItem, name: string, portion: Portion): number {
  const one = { ...pie, quantity: 1 };
  return priceItem(setTopping(one, name, portion)).amount - priceItem(setTopping(one, name, null)).amount;
}

/** Ticks or unticks a request, dropping any it cannot go with. */
export function toggleOption(pie: PieItem, option: string, on: boolean): PieItem {
  let options = pie.options.filter((entry) => entry !== option);
  const next: PieItem = { ...pie };
  if (on) {
    for (const group of exclusive) {
      if (group.includes(option)) options = options.filter((entry) => !group.includes(entry));
    }
    options.push(option);
    if (option === "Extra garlic") delete next.garlic;
    if (option === "Extra seasoning") delete next.seasoning;
  }
  next.options = options;
  return next;
}

/** Leaves the garlic or seasoning off a white pie, or puts it back. */
export function setWhiteExtra(pie: PieItem, extra: "garlic" | "seasoning", wanted: boolean): PieItem {
  const next: PieItem = { ...pie };
  if (wanted) {
    delete next[extra];
    return next;
  }
  next[extra] = false;
  next.options = next.options.filter((option) => option !== (extra === "garlic" ? "Extra garlic" : "Extra seasoning"));
  return next;
}

/** Keeps or removes one of a specialty's own toppings. */
export function setWithout(pie: PieItem, name: string, removed: boolean): PieItem {
  const without = pie.without.filter((entry) => entry !== name);
  return { ...pie, without: removed ? [...without, name] : without };
}

/**
 * The pie as it goes in the cart. Two halves of the same style are one whole
 * pie, and an empty note is no note.
 */
export function finishPie(pie: PieItem): PieItem {
  let done = pie;
  if (hasHalves(pie)) {
    const { left, right } = halfStyles(pie);
    done = left === right ? setWholeStyle(pie, left) : setHalfStyles(pie, left, right);
  }
  done = tidyPie(done);
  return { ...done, notes: cleanNotes(done.notes) };
}

export const NOTE_LENGTH = 80;

export function cleanNotes(notes: string[]): string[] {
  const note = (notes[0] ?? "").replace(/\s+/g, " ").trim().slice(0, NOTE_LENGTH);
  return note ? [note] : [];
}

/** Why a note cannot be sent online, if it cannot. */
export function noteProblem(note: string): string | undefined {
  if (/quarter/i.test(note)) return "Quarter toppings need a phone call so we can price them. Please call us at (609) 368-6224.";
  return undefined;
}

// Tips

/** A percentage of the food total, to the nearest cent. */
export function percentTip(subtotalCents: number, percent: number): number {
  return Math.round((subtotalCents * percent) / 100);
}

/** The most the server accepts as a tip. */
export function largestTip(subtotalCents: number): number {
  return Math.max(subtotalCents, 10_000);
}

/** "5", "5.5" or "$5.50" to cents. Undefined when it is not an amount. */
export function parseDollars(text: string): number | undefined {
  const tidy = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d{1,5}(\.\d{0,2})?$/.test(tidy) && !/^\.\d{1,2}$/.test(tidy)) return undefined;
  return Math.round(Number(tidy) * 100);
}

/** What the customer chose for the tip. "unset" is nothing chosen yet, which means no tip. */
export type TipChoice = { kind: "unset" } | { kind: "none" } | { kind: "percent"; percent: number } | { kind: "custom"; text: string };

/** The tip in cents, or a problem with the amount typed. */
export function tipAmount(choice: TipChoice, subtotalCents: number): { cents: number; problem?: string } {
  if (choice.kind === "percent") return { cents: percentTip(subtotalCents, choice.percent) };
  if (choice.kind !== "custom" || choice.text.trim() === "") return { cents: 0 };
  const cents = parseDollars(choice.text);
  if (cents === undefined) return { cents: 0, problem: "Please enter the tip as an amount, like 5 or 5.50." };
  if (cents > largestTip(subtotalCents)) return { cents: 0, problem: "That tip is more than the order. Please check it." };
  return { cents };
}

// The practice card form

export function cardDigits(text: string): string {
  return text.replace(/\D/g, "").slice(0, 19);
}

/** "4111111111111111" to "4111 1111 1111 1111". */
export function spaceCardNumber(text: string): string {
  return cardDigits(text).replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** "1230" to "12/30". */
export function tidyExpiry(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

/** The first thing wrong with what was typed into the practice card form. */
export function cardProblem(card: { number: string; expiry: string; cvc: string; zip: string }): string | undefined {
  const digits = cardDigits(card.number);
  if (digits.length < 13) return "Please enter the card number.";
  const expiry = /^(\d{2})\/(\d{2})$/.exec(card.expiry);
  if (!expiry || Number(expiry[1]) < 1 || Number(expiry[1]) > 12) return "Please enter the expiration date as month and year, like 12/30.";
  if (!/^\d{3,4}$/.test(card.cvc)) return "Please enter the 3 or 4 digit security code.";
  if (!/^\d{5}$/.test(card.zip)) return "Please enter the 5 digit ZIP code for the card.";
  return undefined;
}

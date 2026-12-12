/**
 * The kitchen's shorthand, both ways.
 *
 * `parseOrder` reads what staff type ("P ½ pep 5:43 Jones") into a priced
 * order. `toShorthand` writes any order item, including online orders, the
 * way the kitchen is used to reading it on the board.
 *
 * Keep the text for corrections. Return an interpretation for the preview
 * even when a problem needs to be fixed before the order can be added.
 */

import { specialtyPies, type PieBase, type SizeId } from "@/data/menu";
import { newPie, type HalfStyle, type OrderItem, type PieItem, type Portion, type SimpleOrderItem, type SliceItem } from "./order";
import { priceItem, type Price } from "./pricing";
import { formatClock } from "./time";
import { formatTime } from "./pickup-times";

const toppingCodes: Record<string, string> = {
  pep: "Pepperoni",
  mush: "Mushrooms",
  xch: "Extra Cheese",
  on: "Onions",
  gp: "Green Peppers",
  sge: "Sausage",
  rob: "Broccoli Rabe",
  brocc: "Broccoli",
  g: "Garlic",
  chick: "Chicken",
  mb: "Meatballs",
  rrp: "Red Roasted Peppers",
  spin: "Spinach",
  bo: "Black Olives",
  ric: "Ricotta Cheese",
  tom: "Fresh Tomato",
  sdt: "Sun Dried Tomatoes",
  anch: "Anchovies",
  basil: "Fresh Basil",
};

/** Other spellings staff use, mapped to the code above. */
const toppingAliases: Record<string, string> = {
  exch: "xch",
  exchs: "xch",
  xchs: "xch",
  pepperoni: "pep",
  mushroom: "mush",
  mushrooms: "mush",
  onion: "on",
  onions: "on",
  sau: "sge",
  saus: "sge",
  sausage: "sge",
  broc: "brocc",
  broccoli: "brocc",
  gar: "g",
  garlic: "g",
  chicken: "chick",
  meatball: "mb",
  meatballs: "mb",
  spinach: "spin",
  olives: "bo",
  ricotta: "ric",
  tomato: "tom",
  anchovy: "anch",
  anchovies: "anch",
};

/** "rc" and "wc" are the Crest made red or white. */
const specialtyCodes: Record<string, { id: string; base?: PieBase }> = {
  bw: { id: "boardwalk" },
  ww: { id: "wildwood" },
  sb: { id: "sunburn" },
  tc: { id: "tram-car" },
  mm: { id: "mack-manco" },
  oc: { id: "ocean-city" },
  rc: { id: "crest", base: "red" },
  wc: { id: "crest", base: "white" },
  ga: { id: "glenwood-avenue" },
  rg: { id: "rio-grande" },
  gn: { id: "golden-nugget" },
  ws: { id: "white-sand" },
};

const optionCodes: Record<string, string> = {
  wd: "Well done",
  hb: "Half baked (not cut)",
  dc: "Double cut",
  nc: "Not cut",
};

const pieHeads: Record<string, SizeId> = {
  p: "large",
  pie: "large",
  pizza: "large",
  pl: "large",
  plain: "large",
  mp: "myPie",
  gf: "glutenFree",
  gluten: "glutenFree",
};

const simpleHeads: Record<string, string> = {
  salad: "caesar",
  salads: "caesar",
  dressing: "dressing-bottle",
  dressings: "dressing-bottle",
  twoliter: "two-liter",
  water: "water",
  waters: "water",
  juice: "juice",
  juices: "juice",
  birch: "birch-beer",
  fountain: "fountain",
  fountains: "fountain",
  soda: "fountain",
  sodas: "fountain",
};

const sliceHeads = new Set(["sl", "slice", "slices"]);
const whiteWords = new Set(["white", "w", "wh"]);
const sodaFlavours: Record<string, string> = { coke: "Coke", diet: "Diet Coke", sprite: "Sprite" };
// A common typo must not quietly become part of a surname. Ask instead of
// autocorrecting, and let staff override this list with "for <name>".
const checkWords = new Set([
  "pepperonni", "pepperroni", "pepproni", "peperoni", "pepp", "mushrom", "mushroms", "muhs", "sasuage", "saussage", "sausagee",
  "extra", "xtra", "lt", "lite", "light", "no", "chz", "cheese", "sauce", "half", "quarter", "am", "pm",
]);
const tablePattern = /^(?:[btco][1-4]|0[1-4])$/;

function toppingName(word: string): string | undefined {
  const code = Object.hasOwn(toppingAliases, word) ? toppingAliases[word] : word;
  return Object.hasOwn(toppingCodes, code) ? toppingCodes[code] : undefined;
}

function isItemWord(word: string): boolean {
  return (
    Object.hasOwn(pieHeads, word) ||
    Object.hasOwn(simpleHeads, word) ||
    sliceHeads.has(word) ||
    whiteWords.has(word) ||
    Object.hasOwn(specialtyCodes, word) ||
    toppingName(word) !== undefined
  );
}

function isKnownWord(word: string): boolean {
  return isItemWord(word) || Object.hasOwn(optionCodes, word) || /^[yn]{2}$/.test(word) || word === "1/2" || word === "s";
}

export interface ParsedLine {
  /** The line as typed. */
  text: string;
  items: OrderItem[];
  /** Things staff should look at, in plain words. */
  warnings: string[];
}

export interface ParsedOrder {
  lines: ParsedLine[];
  items: OrderItem[];
  /** Fix these before saving. A warning alone doesn't prevent a save. */
  problems: string[];
  /** Minutes since midnight, if a time was typed. */
  time?: number;
  timeToken?: string;
  /** Ten digits for a callback. This does not grant permission to send texts. */
  phone?: string;
  name?: string;
  table?: string;
  /** The amount due staff typed ("$56"), in cents. It overrides ours. */
  amountTyped?: number;
  paid: boolean;
  /** "OL" was typed. Online orders now arrive by themselves. */
  online: boolean;
  toGo: boolean;
  here: boolean;
  /** Our own total for the items. */
  price: Price;
}

/**
 * The restaurant opens late morning and closes at night, so 11 and 12 are
 * read as written and 1 to 10 as afternoon or evening.
 */
function toMinutes(hour: number, minute: number): number | undefined {
  if (hour < 1 || hour > 12 || minute > 59) return undefined;
  const hour24 = hour >= 11 ? hour : hour + 12;
  return hour24 * 60 + minute;
}

function capitalise(word: string): string {
  return word === word.toLowerCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

interface OrderLevel extends Omit<ParsedOrder, "lines" | "items" | "name" | "price"> {
  nameParts: string[];
}

function readTime(order: OrderLevel, token: string, time: number | undefined) {
  if (time === undefined) {
    order.problems.push(`Check “${token}”. Type a pickup time like 645 or 6:45.`);
    return;
  }
  if (order.time !== undefined) order.problems.push("Choose one pickup time for the whole order.");
  order.time = time;
  order.timeToken = token;
}

/** Splits "pmush", "prg" or "3salads" into the words staff meant. */
function splitGlued(word: string): string[] {
  if (isKnownWord(word) || tablePattern.test(word)) return [word];
  const counted = /^(\d{1,2})([a-z].*)$/.exec(word);
  if (counted) {
    const rest = splitGlued(counted[2]);
    if (rest.every(isKnownWord)) return [counted[1], ...rest];
  }
  const headed = /^(mp|gf|sl|p)(.+)$/.exec(word);
  if (headed && isKnownWord(headed[2])) return [headed[1], headed[2]];
  return [word];
}

function parseLine(raw: string, order: OrderLevel): ParsedLine {
  const line: ParsedLine = { text: raw.trim(), items: [], warnings: [] };
  const pieOptions: string[] = [];
  const pieNotes: string[] = [];
  const without: string[] = [];
  let noGarlic = false;
  let noSeasoning = false;

  let text = ` ${raw} `.replace(/[*`]/g, " ").replace(/½/g, " 1/2 ");

  const take = (pattern: RegExp, use: (match: RegExpExecArray) => string | void) => {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    text = text.replace(new RegExp(pattern.source, flags), (...args) => {
      const groups = args.slice(0, -2) as unknown as RegExpExecArray;
      return ` ${use(groups) ?? ""} `;
    });
  };

  // Collect callbacks before reading times or stripping the old "(8 pies)"
  // counts. A partial phone number must never turn into a pickup number.
  take(/(?<!\S)(?:\+?1[ .-]*)?(?:\(\d{3}\)|\d{3})[ .-]*\d{3}[ .-]*\d{4}(?!\S)/, ([phone]) => {
    if (order.phone) order.problems.push("Keep just one callback number.");
    order.phone = phone.replace(/\D/g, "").slice(-10);
  });
  take(/\(\s*\d+\s*pies?\s*\)/i, () => {});
  take(/\(([^()]*)\)/, ([, note]) => {
    if (/^\d+$/.test(note.trim())) order.problems.push("Check the phone number. Include all 10 digits.");
    else if (note.trim()) pieNotes.push(note.trim());
  });
  take(/\$\s*(\d+(?:\.\d{1,2})?)(?!\S)/, (m) => {
    const cents = Math.round(Number(m[1]) * 100);
    if (order.amountTyped !== undefined || cents > 2147483647) order.problems.push("Check the total and type just one dollar amount.");
    else order.amountTyped = cents;
  });
  take(/\bcut\s*(?:into|in)\s*(\d+)?/i, (m) => {
    pieNotes.push(m[1] ? `cut in ${m[1]}` : "cut");
  });
  take(/\bcuts\b/i, () => {
    pieNotes.push("cuts");
  });
  take(/\bvacuum\s*sealed\b/i, () => {
    pieNotes.push("vacuum sealed");
  });
  take(/\b(?:quarter|1\/4)\s+([a-z]+)/i, (m) => {
    pieNotes.push(`quarter ${m[1].toLowerCase()}`);
  });
  take(/\bto\s?go\b/i, () => {
    order.toGo = true;
  });
  take(/\b(?:for\s+)?here\b/i, () => {
    order.here = true;
  });
  take(/\b(?:pd|paid)\b/i, () => {
    order.paid = true;
  });
  take(/\bol\b/i, () => {
    order.online = true;
  });
  // Names can collide with kitchen words ("Tom White"). Use "for" to
  // explicitly separate the name from the items on this line.
  take(/\bfor\s+(?=(?:[btco][1-4]|0[1-4])\b)/i, () => {});
  take(/\bfor\s+([\p{L}\p{M}'’.-]+(?:\s+[\p{L}\p{M}'’.-]+)*)(?=\s|$)/iu, ([, name]) => {
    order.nameParts.push(...name.split(/\s+/).map(capitalise));
  });
  take(/\b(?:lt|lite|light|lightly)\s*(?:wd|well\s*done)\b/i, () => {
    pieOptions.push("Lightly well done");
  });
  take(/\b(?:lt|lite|light)\s*(?:chz|cheese)\b/i, () => {
    pieOptions.push("Light cheese");
  });
  take(/\bno\s*(?:chz|cheese)\b/i, () => {
    pieOptions.push("No cheese");
  });
  take(/\b(?:xtra|extra|ex|x)\s*(?:sce|sauce)\b/i, () => {
    pieOptions.push("Extra sauce");
  });
  take(/\b(?:lt|lite|light)\s*(?:sce|sauce)\b/i, () => {
    pieOptions.push("Light sauce");
  });
  take(/\blightly\s*cooked\b/i, () => {
    pieOptions.push("Lightly cooked");
  });
  take(/\b(?:xtra|extra|ex|x)\s*(?:chz|cheese)\b/i, () => "xch");
  take(/\b(?:extra|xtra)\s+(ric(?:otta)?|g(?:arlic)?|s(?:easoning)?)\b/i, ([, word]) => {
    const first = word[0].toLowerCase();
    pieOptions.push(first === "r" ? "Extra ricotta" : first === "g" ? "Extra garlic" : "Extra seasoning");
  });
  take(/\b(?:gluten[-\s]+free|gf)(?:\s+(?:pies?|pizzas?))?\b/i, () => "gf");
  take(/\bmy\s+pies?\b/i, () => "mp");
  take(/\blarge(?:\s+(?:pies?|pizzas?))?\b/i, () => "p");
  take(/\bwhite\s+(?:pies?|pizzas?)\b/i, () => "white");
  take(/\b(?:plain|traditional|red)\s+(?:pies?|pizzas?)\b/i, () => "plain");
  take(/\b(?:pies|pizzas)\b/i, () => "p");
  take(/\bgreen\s+peppers?\b/i, () => "gp");
  take(/\bblack\s+olives?\b/i, () => "bo");
  take(/\b(?:red\s+roasted|roasted\s+red)\s+peppers?\b/i, () => "rrp");
  take(/\bbroccoli\s+rabe\b/i, () => "rob");
  take(/\bsun[-\s]+dried\s+tomato(?:es)?\b/i, () => "sdt");
  take(/\bwell\s*done\b/i, () => "wd");
  take(/\bhalf\s*baked\b/i, () => "hb");
  take(/\bhalf\b/i, () => "1/2");
  take(/\bdouble\s*cut\b/i, () => "dc");
  take(/\b(?:not|no)\s*cut\b/i, () => "nc");
  take(/\b(?:2|two)\s*-?\s*lit(?:er|re)s?\b/i, () => "twoliter");
  take(/\bbirch\s*beers?\b/i, () => "birch");
  take(/\b1\/2\s+no\s+([a-z]+)\b/i, ([, word]) => {
    if (!toppingName(word.toLowerCase())) order.problems.push("Check which topping to leave off half.");
    else pieNotes.push("½ no " + word.toLowerCase());
  });
  take(/\bno\s+([a-z]+)\b/i, (m) => {
    const word = m[1].toLowerCase();
    const name = toppingName(word);
    if (name === "Garlic") noGarlic = true;
    else if (word === "s" || word === "seasoning") noSeasoning = true;
    else if (name) without.push(name);
    else order.problems.push("Check “" + m[0] + "”. Put a special request in parentheses.");
  });
  take(/\badd\b/i, () => {});
  take(/\b(?:lt|lite|light)\s+([a-z]+)\b/i, ([original, word]) => {
    if (!toppingName(word.toLowerCase())) return original;
    pieNotes.push("light " + word.toLowerCase());
    return word;
  });

  const words = text
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((word) => {
      const parts = splitGlued(word.toLowerCase());
      return parts.length > 1 ? parts : [word];
    });

  let item: OrderItem | undefined;
  let portion: Portion = "whole";
  let quantity = 1;
  let afterPickup = false;
  let skipSuffixAt = -1;

  const start = (next: OrderItem) => {
    next.quantity = quantity;
    quantity = 1;
    portion = "whole";
    item = next;
    line.items.push(next);
  };
  const pie = (): PieItem => {
    if (item?.type !== "pie") start(newPie("large"));
    return item as PieItem;
  };
  const halfStyle = (target: PieItem, style: HalfStyle) => {
    if (portion === "left") target.left = { ...target.left, ...style };
    else target.right = { ...target.right, ...style };
  };
  const isWhiteHere = (target: PieItem): boolean => {
    const style = portion === "left" ? target.left : portion === "right" ? target.right : undefined;
    return (style?.base ?? target.base) === "white";
  };

  words.forEach((original, index) => {
    const word = original.toLowerCase();
    const next = words[index + 1]?.toLowerCase();

    if (index === skipSuffixAt) return;
    if (afterPickup && ["tom", "white", "basil", "bo"].includes(word)) {
      order.nameParts.push(capitalise(original));
      return;
    }
    const clock = /^(\d{1,2})(?::?([\do]{2}))?([ap]m)?$/.exec(word);
    if (clock && (word.includes(":") || clock[3] || next === "am" || next === "pm")) {
      const hour = Number(clock[1]);
      const minute = Number((clock[2] ?? "00").replace(/o/g, "0"));
      const suffix = clock[3] ?? (next === "am" || next === "pm" ? next : undefined);
      let token = original;
      if (suffix && !clock[3]) {
        skipSuffixAt = index + 1;
        token += " " + words[index + 1];
      }
      const time = toMinutes(hour, minute);
      readTime(order, token, suffix && time !== undefined ? (hour % 12 + (suffix === "pm" ? 12 : 0)) * 60 + minute : time);
      afterPickup = Boolean(item);
      return;
    }
    if (tablePattern.test(word)) {
      const table = word.replace(/^0/, "o");
      if (order.table && order.table !== table) order.problems.push("Choose one table for the whole order.");
      order.table = table;
      return;
    }
    if (/^\d+$/.test(word)) {
      if (word.length <= 2 && next && isItemWord(next) && (!item || Object.hasOwn(simpleHeads, next) || sliceHeads.has(next))) {
        if (Number(word) === 0) order.problems.push("Use at least one of each item.");
        else quantity = Number(word);
        return;
      }
      if (word.length <= 2 && item && next && Object.hasOwn(pieHeads, next)) {
        order.problems.push("Put / before another pie or use a time like 6:00.");
        return;
      }
      if (word.length > 4) {
        order.problems.push("Check the phone number. Include all 10 digits.");
        return;
      }
      const time = word.length >= 3 ? toMinutes(Number(word.slice(0, -2)), Number(word.slice(-2))) : toMinutes(Number(word), 0);
      readTime(order, original, time);
      afterPickup = Boolean(item);
      return;
    }
    if (word === "1/2") {
      if (portion === "right") order.problems.push("Use only two halves per pie. Separate pies with /.");
      if (!next || !(toppingName(next) || Object.hasOwn(specialtyCodes, next) || whiteWords.has(next) || next === "plain")) {
        order.problems.push("Add a topping or pie style after each half.");
      }
      pie();
      portion = portion === "whole" ? "left" : "right";
      return;
    }
    if (item?.type === "pie" && (word === "plain" || word === "pl")) {
      if (portion !== "whole") halfStyle(item, { base: "red" });
      else if (item.toppings.length || item.specialty || item.base === "white") {
        order.problems.push("Use / before a separate plain pie.");
      }
      return;
    }
    if (Object.hasOwn(pieHeads, word)) {
      start(newPie(pieHeads[word]));
      return;
    }
    if (sliceHeads.has(word)) {
      start({ type: "slice", quantity: 1, toppings: [], notes: [] });
      return;
    }
    if (Object.hasOwn(simpleHeads, word)) {
      start({ type: "simple", quantity: 1, itemId: simpleHeads[word], notes: [] });
      return;
    }
    if (item?.type === "simple" && item.itemId === "two-liter" && Object.hasOwn(sodaFlavours, word)) {
      item.detail = word === "diet" && next === "coke" ? sodaFlavours.diet : (item.detail ?? sodaFlavours[word]);
      return;
    }
    if (whiteWords.has(word)) {
      const target = pie();
      if (portion === "whole") target.base = "white";
      else halfStyle(target, { base: "white" });
      return;
    }
    if (Object.hasOwn(specialtyCodes, word)) {
      const code = specialtyCodes[word];
      const target = pie();
      const existing = portion === "whole" ? target.specialty : target[portion]?.specialty;
      if (existing) order.problems.push("Use / between pies or mark each half with 1/2.");
      if (portion === "whole") {
        target.specialty = code.id;
        target.base = code.base ?? specialtyPies.find((entry) => entry.id === code.id)!.base;
      } else {
        halfStyle(target, { specialty: code.id, base: code.base ?? specialtyPies.find((entry) => entry.id === code.id)!.base });
      }
      return;
    }
    const topping = toppingName(word);
    if (topping) {
      if (item?.type === "slice") {
        item.toppings.push(topping);
        return;
      }
      const target = pie();
      if (topping === "Garlic" && isWhiteHere(target)) target.garlic = true;
      else target.toppings.push({ name: topping, portion });
      return;
    }
    if (word === "s") {
      pie().seasoning = true;
      return;
    }
    if (/^[yn]{2}$/.test(word)) {
      const target = pie();
      target.garlic = word[0] === "y";
      target.seasoning = word[1] === "y";
      return;
    }
    if (Object.hasOwn(optionCodes, word)) {
      pie().options.push(optionCodes[word]);
      return;
    }
    if (/^[btco]\d+$/i.test(original)) {
      order.problems.push("Check the table code. Use B, C, T or O followed by 1 through 4.");
      return;
    }
    if (checkWords.has(word)) {
      order.problems.push("Check “" + original + "”. Use a topping code or type “for” before a name.");
      return;
    }
    if (/^[\p{L}][\p{L}\p{M}\d'’.-]*$/iu.test(original)) {
      order.nameParts.push(capitalise(original));
      return;
    }
    order.problems.push("Check “" + original + "”. Put special requests in parentheses.");
    line.warnings.push(`Not sure what "${original}" means`);
  });

  const pies = line.items.filter((entry): entry is PieItem => entry.type === "pie");
  const hasPieDetails = pieOptions.length + pieNotes.length + without.length > 0 || noGarlic || noSeasoning;
  if (pies.length === 0 && hasPieDetails && line.items.length === 0) {
    order.problems.push("Put each request on the same line as its pie.");
  }
  if (line.items.length > 1 && hasPieDetails) order.problems.push("Use / between items so each request goes on the right one.");
  const last = pies[pies.length - 1];
  if (last) {
    last.options.push(...pieOptions);
    last.notes.push(...pieNotes);
    last.without.push(...without);
    if (noGarlic) last.garlic = false;
    if (noSeasoning) last.seasoning = false;
  } else if (pieNotes.length > 0 && line.items.length > 0) {
    line.items[line.items.length - 1].notes.push(...pieNotes);
  }

  for (const entry of pies) {
    if (new Set(entry.toppings.map((topping) => topping.name)).size < entry.toppings.length) {
      order.problems.push("A topping appears twice. Choose whole or half, or put a special request in parentheses.");
    }
    if (entry.specialty && (entry.left || entry.right)) order.problems.push("Mark each pie style with 1/2.");
    if (entry.options.includes("No cheese") && entry.toppings.some((t) => t.name === "Extra Cheese")) {
      order.problems.push("Choose no cheese or extra cheese.");
    }
    if (entry.base === "red" && entry.options.some((option) => ["Extra garlic", "Extra ricotta", "Extra seasoning"].includes(option))) {
      order.problems.push("Use g or ric for a topping on a red pie. Check any other extras.");
    }
  }
  for (const entry of line.items) {
    if (priceItem(entry).unsure) line.warnings.push("Check the price of this one");
  }
  return line;
}

/**
 * Turns what was typed in the entry box into one item per line. Items are
 * typed on lines of their own or with "/" between them, with or without
 * spaces round it ("P pep / Mp" and "P pep/Mp" are both two pies). A
 * fraction such as 1/2 or 1/4 is left alone.
 */
export function entryLines(text: string): string {
  return text
    .replace(/(?<!\d)1\s*\/\s*([24])(?!\d)/g, "1\u0000$1")
    .split(/\r?\n|\s*\/\s*/)
    .map((line) => line.replace(/\u0000/g, "/").trim())
    .filter((line) => line !== "")
    .join("\n");
}

/** Reads an order typed in shorthand, one item per line. */
export function parseOrder(text: string): ParsedOrder {
  const order: OrderLevel = { problems: [], nameParts: [], paid: false, online: false, toGo: false, here: false };
  const lines = entryLines(text)
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .map((line) => parseLine(line, order));
  const items = lines.flatMap((line) => line.items);

  const amount = items.reduce((sum, item) => sum + priceItem(item).amount, 0);
  const unsure = items.some((item) => priceItem(item).unsure);

  return {
    lines,
    items,
    time: order.time,
    timeToken: order.timeToken,
    phone: order.phone,
    problems: [...new Set(order.problems)],
    name: order.nameParts.length > 0 ? order.nameParts.join(" ") : undefined,
    table: order.table,
    amountTyped: order.amountTyped,
    paid: order.paid,
    online: order.online,
    toGo: order.toGo,
    here: order.here,
    price: { amount, unsure },
  };
}

/**
 * Change only the typed minute. A matching number could be a quantity, part
 * of a phone number, a cut count or a dollar amount. Only accept a match if
 * removing it actually clears the time.
 */
export function replacePickupTime(raw: string, minutes: number | null): string {
  const { timeToken, problems, name } = parseOrder(raw);
  const replacement = minutes === null ? "" : minutes >= 11 * 60 && minutes < 23 * 60 ? formatTime(minutes) : formatClock(minutes);
  if (problems.length) return raw;
  if (!timeToken) return (raw.trimEnd() + " " + replacement).trim();
  for (const match of raw.matchAll(new RegExp(timeToken.replace(" ", "\\s+"), "g"))) {
    const before = raw.slice(0, match.index);
    const after = raw.slice(match.index + match[0].length);
    const candidate = parseOrder(before + " " + after);
    if (candidate.time !== undefined || candidate.problems.length) continue;
    if (replacement) return before + replacement + after;
    const rest = after.replace(/^[ \t]+/, "");
    if (candidate.name !== name) {
      // "P 615 Tom White" would otherwise become a white pie with tomato.
      const protectedName = (before + "for " + rest).trim();
      return parseOrder(protectedName).name === name ? protectedName : raw;
    }
    return (before + rest).trim();
  }
  return raw;
}

const codeForTopping = Object.fromEntries(Object.entries(toppingCodes).map(([code, name]) => [name, code]));
const codeForOption: Record<string, string> = {
  ...Object.fromEntries(Object.entries(optionCodes).map(([code, name]) => [name, code])),
  "Lightly well done": "lite wd",
  "Light cheese": "lt chz",
  "No cheese": "no chz",
  "Extra sauce": "xtra sce",
  "Light sauce": "lt sce",
};
const headForSize: Record<SizeId, string> = { large: "P", myPie: "Mp", glutenFree: "Gf" };

function specialtyCode(id: string, base: PieBase): string {
  if (id === "crest") return base === "white" ? "wc" : "rc";
  return Object.keys(specialtyCodes).find((code) => specialtyCodes[code].id === id) ?? id;
}

function styleWords(style: HalfStyle | undefined, pieBase: PieBase): string[] {
  if (style?.specialty) return [specialtyCode(style.specialty, style.base ?? pieBase)];
  if (style?.base === "white") return ["white"];
  return [];
}

function pieShorthand(pie: PieItem): string {
  const words: string[] = [headForSize[pie.size]];
  const codes = (portion: Portion) =>
    pie.toppings.filter((topping) => topping.portion === portion).map((topping) => codeForTopping[topping.name] ?? topping.name);

  if (pie.specialty) words.push(specialtyCode(pie.specialty, pie.base));
  else if (pie.base === "white") words.push("white");
  words.push(...codes("whole"));

  for (const portion of ["left", "right"] as const) {
    const half = [...styleWords(portion === "left" ? pie.left : pie.right, pie.base), ...codes(portion)];
    if (half.length > 0) words.push("½", ...half);
  }

  words.push(...pie.without.map((name) => `no ${codeForTopping[name] ?? name.toLowerCase()}`));

  const anyWhite =
    pie.base === "white" ||
    [pie.left, pie.right].some(
      (style) => style?.base === "white" || specialtyPies.find((entry) => entry.id === style?.specialty)?.base === "white",
    );
  if (!anyWhite && pie.garlic === false) words.push("no g");
  if (!anyWhite && pie.seasoning !== undefined) words.push(pie.seasoning ? "s" : "no s");
  if (anyWhite) words.push(`${pie.garlic === false ? "n" : "y"}${pie.seasoning === false ? "n" : "y"}`);

  words.push(...pie.options.map((option) => codeForOption[option] ?? option.toLowerCase()));
  words.push(...pie.notes);
  return words.join(" ");
}

const simpleShorthand: Record<string, [one: string, many: string]> = {
  caesar: ["Salad", "Salads"],
  "dressing-bottle": ["Dressing", "Dressings"],
  "two-liter": ["2liter", "2liter"],
  water: ["Water", "Waters"],
  juice: ["Juice", "Juices"],
  "birch-beer": ["Birch beer", "Birch beers"],
  fountain: ["Fountain", "Fountains"],
};

/** One board line for an item, the way the kitchen writes it. */
export function toShorthand(item: OrderItem): string {
  const count = item.quantity > 1 ? `${item.quantity} ` : "";
  if (item.type === "pie") return count + pieShorthand(item);
  if (item.type === "slice") {
    const slice: SliceItem = item;
    return [`${count}Sl`, ...slice.toppings.map((name) => codeForTopping[name] ?? name), ...slice.notes].join(" ");
  }
  const simple: SimpleOrderItem = item;
  const [one, many] = simpleShorthand[simple.itemId] ?? [simple.itemId, simple.itemId];
  return [count + (simple.quantity > 1 ? many : one), simple.detail?.toLowerCase(), ...simple.notes].filter(Boolean).join(" ");
}

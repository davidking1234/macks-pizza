/**
 * The kitchen's shorthand, both ways.
 *
 * `parseOrder` reads what staff type ("P ½ pep 5:43 Jones") into a priced
 * order. `toShorthand` writes any order item, including online orders, the
 * way the kitchen is used to reading it on the board.
 *
 * The reader never refuses a line. Words it does not know become the
 * customer's name or a note, and anything it cannot price exactly is flagged
 * for staff to check.
 */

import { specialtyPies, type PieBase, type SizeId } from "@/data/menu";
import { newPie, type HalfStyle, type OrderItem, type PieItem, type Portion, type SimpleOrderItem, type SliceItem } from "./order";
import { priceItem, type Price } from "./pricing";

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
  twoliter: "two-liter",
  water: "water",
  waters: "water",
  juice: "juice",
  juices: "juice",
  birch: "birch-beer",
  fountain: "fountain",
  soda: "fountain",
  sodas: "fountain",
};

const sliceHeads = new Set(["sl", "slice", "slices"]);
const whiteWords = new Set(["white", "w", "wh"]);
const sodaFlavours: Record<string, string> = { coke: "Coke", diet: "Diet Coke", sprite: "Sprite" };
const tablePattern = /^(?:[btco][1-4]|0[1-4])$/;

function toppingName(word: string): string | undefined {
  return toppingCodes[toppingAliases[word] ?? word];
}

function isItemWord(word: string): boolean {
  return (
    word in pieHeads ||
    word in simpleHeads ||
    sliceHeads.has(word) ||
    whiteWords.has(word) ||
    word in specialtyCodes ||
    toppingName(word) !== undefined
  );
}

function isKnownWord(word: string): boolean {
  return isItemWord(word) || word in optionCodes || /^[yn]{2}$/.test(word) || word === "1/2" || word === "s";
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
  /** Minutes since midnight, if a time was typed. */
  time?: number;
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

interface OrderLevel {
  time?: number;
  nameParts: string[];
  table?: string;
  amountTyped?: number;
  paid: boolean;
  online: boolean;
  toGo: boolean;
  here: boolean;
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

  let text = ` ${raw} `.replace(/[*`]/g, " ").replace(/½/g, " 1/2 ").replace(/\([^)]*\)/g, " ");

  const take = (pattern: RegExp, use: (match: RegExpExecArray) => string | void) => {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    text = text.replace(new RegExp(pattern.source, flags), (...args) => {
      const groups = args.slice(0, -2) as unknown as RegExpExecArray;
      return ` ${use(groups) ?? ""} `;
    });
  };

  take(/\$\s*(\d+(?:\.\d{1,2})?)/i, (m) => {
    order.amountTyped = Math.round(Number(m[1]) * 100);
  });
  take(/\b(\d{1,2}):([\do]{2})\b/i, (m) => {
    const time = toMinutes(Number(m[1]), Number(m[2].replace(/o/gi, "0")));
    if (time !== undefined) order.time = time;
  });
  take(/\bcut\s*(?:in|into)\s*(\d+)?/i, (m) => {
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
  take(/\bwell\s*done\b/i, () => "wd");
  take(/\bhalf\s*baked\b/i, () => "hb");
  take(/\bdouble\s*cut\b/i, () => "dc");
  take(/\b(?:not|no)\s*cut\b/i, () => "nc");
  take(/\b(?:2|two)\s*-?\s*lit(?:er|re)s?\b/i, () => "twoliter");
  take(/\bbirch\s*beer\b/i, () => "birch");
  take(/\bno\s+([a-z]+)\b/i, (m) => {
    const word = m[1].toLowerCase();
    const name = toppingName(word);
    if (name === "Garlic") noGarlic = true;
    else if (word === "s" || word === "seasoning") noSeasoning = true;
    else if (name) without.push(name);
    else return m[0];
  });
  take(/\badd\b/i, () => {});
  take(/\blite\b/i, () => {
    pieNotes.push("lite");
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
    if (style?.specialty) return specialtyPies.find((entry) => entry.id === style.specialty)?.base === "white";
    return (style?.base ?? target.base) === "white";
  };

  words.forEach((original, index) => {
    const word = original.toLowerCase();
    const next = words[index + 1]?.toLowerCase();

    if (tablePattern.test(word)) {
      order.table = word.replace(/^0/, "o");
      return;
    }
    if (/^\d+$/.test(word)) {
      if (word.length <= 2 && !item && next !== undefined && isItemWord(next)) {
        quantity = Number(word);
        return;
      }
      const time =
        word.length >= 3 ? toMinutes(Number(word.slice(0, -2)), Number(word.slice(-2))) : toMinutes(Number(word), 0);
      if (time !== undefined) order.time = time;
      else line.warnings.push(`Not sure what "${original}" means`);
      return;
    }
    if (word === "1/2") {
      pie();
      portion = portion === "whole" ? "left" : "right";
      return;
    }
    if (word in pieHeads) {
      start(newPie(pieHeads[word]));
      return;
    }
    if (sliceHeads.has(word)) {
      start({ type: "slice", quantity: 1, toppings: [], notes: [] });
      return;
    }
    if (word in simpleHeads) {
      start({ type: "simple", quantity: 1, itemId: simpleHeads[word], notes: [] });
      return;
    }
    if (item?.type === "simple" && item.itemId === "two-liter" && word in sodaFlavours) {
      item.detail = word === "diet" && next === "coke" ? sodaFlavours.diet : (item.detail ?? sodaFlavours[word]);
      return;
    }
    if (whiteWords.has(word)) {
      const target = pie();
      if (portion === "whole") target.base = "white";
      else halfStyle(target, { base: "white" });
      return;
    }
    if (word in specialtyCodes) {
      const code = specialtyCodes[word];
      const target = pie();
      if (portion === "whole") {
        target.specialty = code.id;
        target.base = code.base ?? specialtyPies.find((entry) => entry.id === code.id)!.base;
      } else {
        halfStyle(target, { specialty: code.id });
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
    if (word in optionCodes) {
      pie().options.push(optionCodes[word]);
      return;
    }
    if (/^[a-z][a-z'.-]*$/i.test(original)) {
      if (word.length > 1 || order.nameParts.length > 0) order.nameParts.push(capitalise(original));
      return;
    }
    line.warnings.push(`Not sure what "${original}" means`);
  });

  const pies = line.items.filter((entry): entry is PieItem => entry.type === "pie");
  const hasPieDetails = pieOptions.length + pieNotes.length + without.length > 0 || noGarlic || noSeasoning;
  if (pies.length === 0 && hasPieDetails && line.items.length === 0) pies.push(pie());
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
    .replace(/(\d)\/(?=\d)/g, "$1\u0000")
    .split(/\r?\n|\s*\/\s*/)
    .map((line) => line.replace(/\u0000/g, "/").trim())
    .filter((line) => line !== "")
    .join("\n");
}

/** Reads an order typed in shorthand, one item per line. */
export function parseOrder(text: string): ParsedOrder {
  const order: OrderLevel = { nameParts: [], paid: false, online: false, toGo: false, here: false };
  const lines = text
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

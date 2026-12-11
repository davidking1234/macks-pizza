import { describe, expect, it } from "vitest";
import {
  addLine,
  cardProblem,
  cartCount,
  cartPies,
  cartTotal,
  checkItem,
  cleanNotes,
  finishPie,
  groupSame,
  includedToppings,
  newOrderKey,
  noteProblem,
  orderAgain,
  parseDollars,
  percentTip,
  pieBases,
  readCart,
  removeLine,
  replaceLine,
  requestsFor,
  setCrestWhite,
  setHalfStyles,
  setLineQuantity,
  setTopping,
  setWhiteExtra,
  setWholeStyle,
  setWithout,
  spaceCardNumber,
  tidyExpiry,
  tipAmount,
  toggleOption,
  toppingCost,
  whiteExtras,
  writeCart,
  type CartLine,
} from "./cart";
import { newPie, type OrderItem, type PieItem } from "./order";
import { priceItem } from "./pricing";

const water: OrderItem = { type: "simple", quantity: 2, itemId: "water", notes: [] };
const slice: OrderItem = { type: "slice", quantity: 1, toppings: ["Pepperoni"], notes: [] };

describe("the cart", () => {
  it("adds, changes and removes lines and keeps a running total", () => {
    let lines: CartLine[] = addLine([], newPie("large"));
    lines = addLine(lines, water);
    expect(cartTotal(lines)).toBe(2800 + 600);
    expect(cartPies(lines)).toBe(1);
    expect(cartCount(lines)).toBe(3);

    lines = setLineQuantity(lines, lines[0].id, 3);
    expect(cartPies(lines)).toBe(3);
    expect(cartPies(lines, lines[0].id)).toBe(0);
    expect(cartTotal(lines)).toBe(3 * 2800 + 600);

    lines = replaceLine(lines, lines[0].id, newPie("myPie"));
    expect(cartTotal(lines)).toBe(1500 + 600);

    lines = setLineQuantity(lines, lines[1].id, 0);
    expect(lines).toHaveLength(1);
    expect(removeLine(lines, lines[0].id)).toEqual([]);
  });

  it("survives being saved and read back", () => {
    const lines = addLine(addLine([], setTopping(newPie("large"), "Pepperoni", "left")), water);
    expect(readCart(writeCart(lines), "pickup")).toEqual(lines);
  });

  it("drops anything in a saved cart that cannot be read or ordered", () => {
    expect(readCart(null, "pickup")).toEqual([]);
    expect(readCart("not json", "pickup")).toEqual([]);
    expect(readCart('{"lines":"no"}', "pickup")).toEqual([]);
    const saved = JSON.stringify({
      lines: [
        { id: "a", item: newPie("large") },
        { id: "b", item: { type: "pie", size: "huge" } },
        { id: "c", item: slice },
        null,
      ],
    });
    expect(readCart(saved, "pickup").map((line) => line.id)).toEqual(["a"]);
    expect(readCart(saved, "inPerson").map((line) => line.id)).toEqual(["a", "c"]);
  });

  it("says why an item cannot be ordered", () => {
    expect(checkItem(newPie("large"), "pickup").problem).toBeUndefined();
    expect(checkItem(newPie("large"), "pickup", ["large"]).problem).toMatch(/sold out/);
    expect(checkItem(slice, "pickup").problem).toMatch(/restaurant only/);
    expect(checkItem({ ...newPie("large"), quantity: 15 }, "pickup").item?.quantity).toBe(15);
  });
});

describe("ordering again", () => {
  const boardwalk: PieItem = { ...newPie("large"), specialty: "boardwalk" };

  it("keeps what can still be ordered and counts what was skipped", () => {
    const { lines, skipped } = orderAgain([boardwalk, slice, water, { type: "simple", itemId: "gone" }], "pickup", [], 10);
    expect(lines.map((line) => line.item.type)).toEqual(["pie", "simple"]);
    expect(skipped).toBe(2);
  });

  it("leaves out sold out items", () => {
    const { lines, skipped } = orderAgain([boardwalk, newPie("myPie")], "pickup", ["boardwalk"], 10);
    expect(lines).toHaveLength(1);
    expect(skipped).toBe(1);
  });

  it("trims pies past the online limit", () => {
    const { lines, skipped } = orderAgain([{ ...boardwalk, quantity: 8 }, { ...newPie("myPie"), quantity: 5 }, newPie("large")], "pickup", [], 10);
    expect(lines.map((line) => line.item.quantity)).toEqual([8, 2]);
    expect(skipped).toBe(2);
  });

  it("puts identical pies back on one line", () => {
    const { lines, skipped } = orderAgain([boardwalk, newPie("myPie"), boardwalk, water, water], "pickup", [], 10);
    expect(lines.map((line) => [line.item.type, line.item.quantity])).toEqual([
      ["pie", 2],
      ["pie", 1],
      ["simple", 4],
    ]);
    expect(skipped).toBe(0);
    expect(groupSame([{ item: boardwalk, price: 4000 }, { item: boardwalk, price: 4000 }])).toEqual([{ item: { ...boardwalk, quantity: 2 }, price: 8000 }]);
    // The originals are left alone.
    expect(boardwalk.quantity).toBe(1);
  });

  it("has no pie limit inside the restaurant", () => {
    const { lines } = orderAgain([{ ...boardwalk, quantity: 12 }, slice], "inPerson", [], null);
    expect(lines.map((line) => line.item.quantity)).toEqual([12, 1]);
  });
});

describe("building a pie", () => {
  it("switches between traditional, white and specialty pies", () => {
    const white = setWholeStyle(newPie("large"), "white");
    expect(white.base).toBe("white");
    expect(priceItem(white).amount).toBe(3200);

    const sand = setWholeStyle(white, "white-sand");
    expect(sand).toMatchObject({ specialty: "white-sand", base: "white" });
    expect(priceItem(sand).amount).toBe(4000);

    const plain = setWholeStyle(sand, "traditional");
    expect(plain.specialty).toBeUndefined();
    expect(plain.base).toBe("red");
  });

  it("prices a half special the way the owner asked", () => {
    const pie = setHalfStyles(newPie("large"), "traditional", "boardwalk");
    expect(priceItem(pie).amount).toBe(3400);
    expect(checkItem(pie, "pickup").item).toMatchObject({ left: { base: "red" }, right: { specialty: "boardwalk" } });
  });

  it("knows which requests fit the pie", () => {
    const red = newPie("large");
    expect(requestsFor(red).red).toContain("Light sauce");
    expect(requestsFor(red).white).toEqual([]);
    expect(requestsFor(red).red).not.toContain("Extra cheese");

    const white = setWholeStyle(red, "white");
    expect(requestsFor(white).red).toEqual([]);
    expect(requestsFor(white).white).toContain("Extra ricotta");

    const mixed = setHalfStyles(red, "white", "tram-car");
    expect(pieBases(mixed)).toEqual({ red: true, white: true });
    expect(requestsFor(mixed).red.length).toBeGreaterThan(0);
    expect(requestsFor(mixed).white.length).toBeGreaterThan(0);
  });

  it("drops requests that no longer fit when the pie changes", () => {
    let pie = toggleOption(newPie("large"), "Light sauce", true);
    pie = toggleOption(pie, "Well done", true);
    pie = setWholeStyle(pie, "white");
    expect(pie.options).toEqual(["Well done"]);

    pie = setWhiteExtra(pie, "garlic", false);
    expect(pie.garlic).toBe(false);
    pie = setWholeStyle(pie, "traditional");
    expect(pie.garlic).toBeUndefined();
  });

  it("does not let opposite requests be chosen together", () => {
    let pie = toggleOption(newPie("large"), "Light cheese", true);
    pie = toggleOption(pie, "No cheese", true);
    expect(pie.options).toEqual(["No cheese"]);

    pie = toggleOption(pie, "Well done", true);
    pie = toggleOption(pie, "Lightly cooked", true);
    expect(pie.options).toEqual(["No cheese", "Lightly cooked"]);

    pie = toggleOption(pie, "Double cut", true);
    pie = toggleOption(pie, "Half baked (not cut)", true);
    expect(pie.options).toEqual(["No cheese", "Half baked (not cut)"]);
    expect(requestsFor(pie).cutting).toEqual([]);

    pie = toggleOption(pie, "No cheese", false);
    expect(pie.options).toEqual(["Half baked (not cut)"]);
  });

  it("handles garlic and seasoning on white pies", () => {
    const white = setWholeStyle(newPie("large"), "white");
    expect(whiteExtras(white)).toEqual({ garlic: true, seasoning: true });
    expect(whiteExtras(newPie("large"))).toEqual({ garlic: false, seasoning: false });
    // The Golden Nugget lists garlic and seasoning as its own toppings.
    expect(whiteExtras(setWholeStyle(white, "golden-nugget"))).toEqual({ garlic: false, seasoning: false });

    let pie = toggleOption(white, "Extra garlic", true);
    pie = setWhiteExtra(pie, "garlic", false);
    expect(pie.options).toEqual([]);
    pie = toggleOption(pie, "Extra garlic", true);
    expect(pie.garlic).toBeUndefined();
    expect(setWhiteExtra(setWhiteExtra(white, "seasoning", false), "seasoning", true).seasoning).toBeUndefined();
  });

  it("lets the Crest be made white, and only the Crest", () => {
    const crest = setCrestWhite(setWholeStyle(newPie("large"), "crest"), true);
    expect(crest.base).toBe("white");
    expect(checkItem(crest, "pickup").item).toMatchObject({ specialty: "crest", base: "white" });
    expect(whiteExtras(crest)).toEqual({ garlic: false, seasoning: true });
    expect(setCrestWhite(setWholeStyle(newPie("large"), "boardwalk"), true).base).toBe("red");
  });

  it("removes a specialty's own toppings and forgets them when the pie changes", () => {
    let pie = setWholeStyle(newPie("large"), "boardwalk");
    expect(includedToppings(pie)).toEqual(["Pepperoni", "Mushrooms", "Extra Cheese"]);
    pie = setWithout(pie, "Mushrooms", true);
    expect(pie.without).toEqual(["Mushrooms"]);
    expect(setWithout(pie, "Mushrooms", false).without).toEqual([]);
    expect(setWholeStyle(pie, "tram-car").without).toEqual([]);
    expect(includedToppings(setHalfStyles(pie, "boardwalk", "sunburn"))).toEqual([
      "Pepperoni",
      "Mushrooms",
      "Extra Cheese",
      "Sun Dried Tomatoes",
    ]);
  });

  it("puts toppings on the whole pie or a half and prices them", () => {
    let pie = setTopping(newPie("large"), "Pepperoni", "whole");
    pie = setTopping(pie, "Onions", "left");
    pie = setTopping(pie, "Pepperoni", "right");
    expect(pie.toppings).toEqual([
      { name: "Pepperoni", portion: "right" },
      { name: "Onions", portion: "left" },
    ]);
    expect(setTopping(pie, "Onions", null).toppings).toEqual([{ name: "Pepperoni", portion: "right" }]);

    expect(toppingCost(newPie("large"), "Pepperoni", "whole")).toBe(500);
    expect(toppingCost(newPie("large"), "Pepperoni", "left")).toBe(300);
    expect(toppingCost(newPie("myPie"), "Pepperoni", "whole")).toBe(300);
    expect(toppingCost({ ...newPie("large"), quantity: 4 }, "Pepperoni", "whole")).toBe(500);
    // Garlic and ricotta are already on a white pie.
    expect(toppingCost(setWholeStyle(newPie("large"), "white"), "Garlic", "whole")).toBe(0);
    const mixed = setHalfStyles(newPie("large"), "white", "traditional");
    expect(toppingCost(mixed, "Garlic", "left")).toBe(0);
    expect(toppingCost(mixed, "Garlic", "right")).toBe(300);
    expect(toppingCost(mixed, "Garlic", "whole")).toBe(500);
    expect(toppingCost(setHalfStyles(newPie("large"), "white", "golden-nugget"), "Garlic", "whole")).toBe(0);
  });

  it("turns two matching halves back into one whole pie", () => {
    const same = finishPie(setHalfStyles(newPie("large"), "boardwalk", "boardwalk"));
    expect(same.left).toBeUndefined();
    expect(same.specialty).toBe("boardwalk");
    const plain = finishPie(setHalfStyles(newPie("large"), "white", "white"));
    expect(plain).toMatchObject({ base: "white" });
    expect(plain.left).toBeUndefined();
    expect(finishPie(setHalfStyles(newPie("large"), "white", "boardwalk")).left).toEqual({ base: "white" });
  });

  it("tidies the note", () => {
    expect(cleanNotes(["  ring the bell  \n please "])).toEqual(["ring the bell please"]);
    expect(cleanNotes([""])).toEqual([]);
    expect(cleanNotes(["x".repeat(100)])[0]).toHaveLength(80);
    expect(finishPie({ ...newPie("large"), notes: ["   "] }).notes).toEqual([]);
    expect(noteProblem("a quarter mushrooms")).toMatch(/phone call/);
    expect(noteProblem("cut in 10")).toBeUndefined();
  });

  it("builds pies the server accepts", () => {
    let pie = setHalfStyles(newPie("glutenFree"), "white", "crest");
    pie = setTopping(pie, "Chicken", "left");
    pie = setWithout(pie, "Black Olives", true);
    pie = toggleOption(pie, "Extra ricotta", true);
    pie = setWhiteExtra(pie, "seasoning", false);
    pie = { ...pie, notes: ["ring the bell"], quantity: 2 };
    const checked = checkItem(finishPie(pie), "pickup");
    expect(checked.problem).toBeUndefined();
    expect(checked.item).toEqual(finishPie(pie));
    // Half of a $14 white and half of an $18 special, plus a $2 half topping, twice.
    expect(priceItem(checked.item!).amount).toBe((1600 + 200) * 2);
  });
});

describe("tips", () => {
  it("works out a percentage to the cent", () => {
    expect(percentTip(3400, 15)).toBe(510);
    expect(percentTip(1505, 10)).toBe(151);
    expect(percentTip(0, 20)).toBe(0);
  });

  it("is nothing until the customer chooses one", () => {
    expect(tipAmount({ kind: "unset" }, 3400)).toEqual({ cents: 0 });
    expect(tipAmount({ kind: "none" }, 3400)).toEqual({ cents: 0 });
    expect(tipAmount({ kind: "percent", percent: 20 }, 3400)).toEqual({ cents: 680 });
    expect(tipAmount({ kind: "custom", text: "" }, 3400)).toEqual({ cents: 0 });
    expect(tipAmount({ kind: "custom", text: "4.50" }, 3400)).toEqual({ cents: 450 });
    expect(tipAmount({ kind: "custom", text: "lots" }, 3400).problem).toMatch(/amount/);
    // The server takes a tip up to the size of the order, or $100 on a small one.
    expect(tipAmount({ kind: "custom", text: "100" }, 3400)).toEqual({ cents: 10000 });
    expect(tipAmount({ kind: "custom", text: "100.01" }, 3400).problem).toMatch(/more than the order/);
    expect(tipAmount({ kind: "custom", text: "150" }, 20000)).toEqual({ cents: 15000 });
  });

  it("reads a typed amount", () => {
    expect(parseDollars("5")).toBe(500);
    expect(parseDollars("$5.50")).toBe(550);
    expect(parseDollars(" 4.5 ")).toBe(450);
    expect(parseDollars(".75")).toBe(75);
    expect(parseDollars("0")).toBe(0);
    expect(parseDollars("")).toBeUndefined();
    expect(parseDollars("five")).toBeUndefined();
    expect(parseDollars("-3")).toBeUndefined();
    expect(parseDollars("1.999")).toBeUndefined();
  });
});

describe("the practice card form", () => {
  it("spaces the card number and expiry as they are typed", () => {
    expect(spaceCardNumber("4111111111111111")).toBe("4111 1111 1111 1111");
    expect(spaceCardNumber("4111-11")).toBe("4111 11");
    expect(tidyExpiry("1230")).toBe("12/30");
    expect(tidyExpiry("1")).toBe("1");
  });

  it("says what is missing", () => {
    const card = { number: "4111 1111 1111 1111", expiry: "12/30", cvc: "111", zip: "08247" };
    expect(cardProblem(card)).toBeUndefined();
    expect(cardProblem({ ...card, number: "4111" })).toMatch(/card number/);
    expect(cardProblem({ ...card, expiry: "13/30" })).toMatch(/expiration/);
    expect(cardProblem({ ...card, cvc: "1" })).toMatch(/security code/);
    expect(cardProblem({ ...card, zip: "0824" })).toMatch(/ZIP/);
  });
});

describe("order keys", () => {
  it("are long enough for the server and never repeat", () => {
    const keys = new Set(Array.from({ length: 50 }, newOrderKey));
    expect(keys.size).toBe(50);
    for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  });
});

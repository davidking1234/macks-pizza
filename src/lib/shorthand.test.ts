import { describe, expect, it } from "vitest";
import { entryLines, parseOrder, replacePickupTime, toShorthand } from "./shorthand";
import type { PieItem } from "./order";

const at = (hour: number, minute: number) => hour * 60 + minute;

/** Lines and amounts due taken from the 2026 order log. */
describe("real orders from the log", () => {
  it.each([
    ["P ½ pep on 435 $34", 3400, at(16, 35)],
    ["P exch ½ mush wd 433 $36", 3600, at(16, 33)],
    ["P 1/2 sge wd 511 $31", 3100, at(17, 11)],
    ["P sge 550 $33", 3300, at(17, 50)],
    ["P\nP ½ pep ½ sge 619 $62", 6200, at(18, 19)],
    ["P\nP white ric yy 517 $60", 6000, at(17, 17)],
    ["P\nP ½ pep 500 kyle $59", 5900, at(17, 0)],
    ["P sge\nP 502 $61`", 6100, at(17, 2)],
    ["P\nP 535 $56", 5600, at(17, 35)],
  ])("%s", (text, total, time) => {
    const order = parseOrder(text);
    expect(order.price).toEqual({ amount: total, unsure: false });
    expect(order.amountTyped).toBe(total);
    expect(order.time).toBe(time);
  });
});

describe("items", () => {
  it("reads sizes, specials and glued words", () => {
    const order = parseOrder("Mp ga 503\nPrg\nPws\nBw\nPmush\nPep\n3Salads 511");
    expect(order.items.map(toShorthand)).toEqual(["Mp ga", "P rg", "P ws yy", "P bw", "P mush", "P pep", "3 Salads"]);
    expect(order.price.amount).toBe(2400 + 4000 + 4000 + 4000 + 3300 + 3300 + 3000);
    expect(order.time).toBe(at(17, 11));
  });

  it("puts toppings on the whole pie, then each half", () => {
    const [pie] = parseOrder("P gp on exchs ½ pep mush ½ sge").items as PieItem[];
    expect(pie.toppings).toEqual([
      { name: "Green Peppers", portion: "whole" },
      { name: "Onions", portion: "whole" },
      { name: "Extra Cheese", portion: "whole" },
      { name: "Pepperoni", portion: "left" },
      { name: "Mushrooms", portion: "left" },
      { name: "Sausage", portion: "right" },
    ]);
    expect(toShorthand(pie)).toBe("P gp on xch ½ pep mush ½ sge");
  });

  it("reads garlic and seasoning letters on white pies", () => {
    const [pie] = parseOrder("White ric yn").items as PieItem[];
    expect(pie).toMatchObject({ size: "large", base: "white", garlic: true, seasoning: false });
    expect(toShorthand(pie)).toBe("P white ric yn");
  });

  it("does not charge for garlic or ricotta on a white pie", () => {
    expect(parseOrder("P white g ric").price.amount).toBe(3200);
    expect(parseOrder("P g").price.amount).toBe(3300);
  });

  it("reads the Crest red or white", () => {
    const [red, white] = parseOrder("P rc\nMp wc").items as PieItem[];
    expect(red).toMatchObject({ specialty: "crest", base: "red" });
    expect(white).toMatchObject({ specialty: "crest", base: "white", size: "myPie" });
    expect(toShorthand(white)).toBe("Mp wc yy");
  });

  it("uses each Crest half's color for the kitchen and the bill", () => {
    const order = parseOrder("P 1/2 wc ric 1/2 rc g");
    expect(order.items.map(toShorthand)).toEqual(["P ½ wc ric ½ rc g yy"]);
    expect(order.price.amount).toBe(4300);
    expect(parseOrder("P 1/2 wc ric").price.amount).toBe(3400);
    expect(parseOrder("P 1/2 rc ric").price.amount).toBe(3700);
  });

  it("adds and removes toppings on a special", () => {
    const order = parseOrder("Mp ws add SDT NO mush");
    const [pie] = order.items as PieItem[];
    expect(pie.toppings).toEqual([{ name: "Sun Dried Tomatoes", portion: "whole" }]);
    expect(pie.without).toEqual(["Mushrooms"]);
    expect(order.price.amount).toBe(2400 + 300);
    expect(order.name).toBeUndefined();
  });

  it("reads requests and keeps free text as notes", () => {
    const [pie] = parseOrder("Mp lt chz pep xtra sce wd cut in 10").items as PieItem[];
    expect(pie.options).toEqual(["Well done", "Light cheese", "Extra sauce"]);
    expect(pie.notes).toEqual(["cut in 10"]);
    expect(pie.toppings).toEqual([{ name: "Pepperoni", portion: "whole" }]);
  });

  it("charges each half as half of that whole pie", () => {
    // The owner's rule: a half special on a plain pie is $28 plus half of $12.
    expect(parseOrder("P ½ bw").price).toEqual({ amount: 3400, unsure: false });
    expect(parseOrder("P ½ w yy").price).toEqual({ amount: 3000, unsure: false });
    expect(parseOrder("Mp ½ ga ½ pep").price).toEqual({ amount: 1500 + 450 + 200, unsure: false });

    const halves = parseOrder("P ½ ws ric yy ½ gn yy cut in 10");
    expect(halves.price).toEqual({ amount: 4000, unsure: false });
    expect(toShorthand(halves.items[0])).toBe("P ½ ws ric ½ gn yy cut in 10");
  });

  it("flags quarters for a price check", () => {
    const quarters = parseOrder("P quarter broc quarter mb");
    expect(quarters.price.unsure).toBe(true);
    expect(quarters.lines[0].warnings).toContain("Check the price of this one");
    expect((quarters.items[0] as PieItem).notes).toEqual(["quarter broc", "quarter mb"]);
  });

  it("reads lightly well done as its own request", () => {
    const [pie] = parseOrder("P ½ pep ½ mush lite wd 532").items as PieItem[];
    expect(pie.options).toEqual(["Lightly well done"]);
    expect(toShorthand(pie)).toBe("P ½ pep ½ mush lite wd");
    expect(toShorthand(parseOrder("Gf pep lt chz").items[0])).toBe("Gf pep lt chz");
  });

  it("reads slices, drinks and counts", () => {
    const order = parseOrder("Sl sge\nSl\n2liter coke\n2 pl vacuum sealed\n2 waters");
    expect(order.items.map(toShorthand)).toEqual(["Sl sge", "Sl", "2liter coke", "2 P vacuum sealed", "2 Waters"]);
    expect(order.price.amount).toBe(600 + 500 + 800 + 5600 + 600);
  });
});

describe("order details", () => {
  it("reads times typed with or without a colon", () => {
    expect(parseOrder("P 5:43").time).toBe(at(17, 43));
    expect(parseOrder("P 5:oo").time).toBe(at(17, 0));
    expect(parseOrder("P 543").time).toBe(at(17, 43));
    expect(parseOrder("P 1135").time).toBe(at(11, 35));
    expect(parseOrder("P 12:05").time).toBe(at(12, 5));
    expect(parseOrder("P 6").time).toBe(at(18, 0));
    expect(parseOrder("723 p xtra sce wd paid")).toMatchObject({ time: at(19, 23), paid: true });
  });

  it("reads names", () => {
    expect(parseOrder("Mp mb 105 OL Suzy Good")).toMatchObject({ name: "Suzy Good", online: true, time: at(13, 5) });
    expect(parseOrder("P Grace sparks 605 OL").name).toBe("Grace Sparks");
    expect(parseOrder("2 salads Joel Y 6 OL")).toMatchObject({ name: "Joel Y", time: at(18, 0) });
    expect(parseOrder("P ½ mush on to go King")).toMatchObject({ name: "King", toGo: true });
  });

  it("reads tables, including a zero typed for outside", () => {
    expect(parseOrder("P ½ pep ½ sge c1").table).toBe("c1");
    expect(parseOrder("P 01").table).toBe("o1");
    expect(parseOrder("Salad for b1").table).toBe("b1");
    expect(parseOrder("P B2").table).toBe("b2");
  });

  it("ignores counts in brackets and reads the amount due", () => {
    const order = parseOrder("P gp on (8 pies) 610 $263");
    expect(order).toMatchObject({ amountTyped: 26300, time: at(18, 10) });
    expect(order.price.amount).toBe(3800);
  });

  it("never loses a line it does not understand", () => {
    const order = parseOrder("P #7");
    expect(order.items).toHaveLength(1);
    expect(order.lines[0].warnings).toEqual(['Not sure what "#7" means']);
  });
});

describe("one line with a slash between pies", () => {
  it("splits at a slash with or without spaces round it", () => {
    expect(entryLines("P pep / P 1/2 mush 640 Rivera")).toBe("P pep\nP 1/2 mush 640 Rivera");
    expect(entryLines("P pep/P mush 640 Kelly")).toBe("P pep\nP mush 640 Kelly");
    expect(entryLines("P pep /Mp ga/ 2 salads 715 Smith")).toBe("P pep\nMp ga\n2 salads 715 Smith");
    expect(entryLines("  P\r\n\nMp  ")).toBe("P\nMp");
  });

  it("leaves fractions alone", () => {
    expect(entryLines("P 1/2 pep 1/2 sge/P 1/4 mush")).toBe("P 1/2 pep 1/2 sge\nP 1/4 mush");
  });

  it("loses no pie when the spaces are left out", () => {
    const order = parseOrder(entryLines("P pep/P 1/2 mush 640 Kelly"));
    expect(order.items.map(toShorthand)).toEqual(["P pep", "P ½ mush"]);
    expect(order.name).toBe("Kelly");
    expect(order.time).toBe(18 * 60 + 40);
  });
});

describe("taking a call", () => {
  it("keeps the example order intact when staff correct the time", () => {
    const text = "P 1/2 pep 535 DUMMY ORDER";
    expect(parseOrder(text)).toMatchObject({ name: "DUMMY ORDER", time: at(17, 35), price: { amount: 3100 }, problems: [] });
    expect(replacePickupTime(text, at(18, 57))).toBe("P 1/2 pep 6:57 DUMMY ORDER");
    expect(replacePickupTime(text, null)).toBe("P 1/2 pep DUMMY ORDER");
  });

  it("replaces only the pickup number when it also occurs in other fields", () => {
    const text = "2 P cut into 6/2salads 609-555-0100 609 Jensen $609";
    expect(replacePickupTime(text, at(19, 15))).toBe("2 P cut into 6/2salads 609-555-0100 7:15 Jensen $609");
    expect(replacePickupTime("6 P 6 Rose (cut in 6)", null)).toBe("6 P Rose (cut in 6)");
    expect(replacePickupTime("P 6:10   PM Rose", at(18, 45))).toBe("P 6:45 Rose");
    expect(replacePickupTime("P Rose", at(11, 45))).toBe("P Rose 11:45");
    expect(replacePickupTime("P 630 640 Rose", at(18, 45))).toBe("P 630 640 Rose");
  });

  it.each(["6095550100", "609 555 0100", "(609) 555-0100", "+1 609.555.0100", "1-609-555-0100"])(
    "reads %s separately from pickup numbers, prices and quantities",
    (phone) => {
      const text = "  2P   1 / 2 pEp / 2 salads  657  de León " + phone + "  $82";
      const order = parseOrder(text);
      expect(order).toMatchObject({
        phone: "6095550100", name: "De León", time: at(18, 57), price: { amount: 8200 }, amountTyped: 8200, problems: [],
      });
      expect(order.items.map(toShorthand)).toEqual(["2 P ½ pep", "2 Salads"]);
      expect(parseOrder("P Jones " + phone).time).toBeUndefined();
    },
  );

  it("distinguishes a caller's name from the same kitchen words", () => {
    expect(parseOrder("P tom white").items.map(toShorthand)).toEqual(["P white tom yy"]);
    for (const text of ["P for Tom White", "P 640 Tom White", "P 6:40 PM Tom White"]) {
      expect(parseOrder(text)).toMatchObject({ name: "Tom White", price: { amount: 2800 }, problems: [] });
    }
    expect(replacePickupTime("P 535 Tom White", null)).toBe("P for Tom White");
    expect(parseOrder("P O’Neill-Jones").name).toBe("O’Neill-Jones");
    expect(parseOrder("P 605 Guest0").name).toBe("Guest0");
    expect(parseOrder("Salad for B1")).toMatchObject({ table: "b1", name: undefined });
  });

  it("keeps counts, table codes and 12-hour clock times distinct", () => {
    expect(parseOrder("2 P")).toMatchObject({ items: [{ quantity: 2 }], time: undefined });
    expect(parseOrder("P 2")).toMatchObject({ items: [{ quantity: 1 }], time: at(14, 0) });
    expect(parseOrder("P 2 salads B1")).toMatchObject({ items: [{ quantity: 1 }, { quantity: 2 }], time: undefined, table: "b1" });
    expect(parseOrder("P 11:45 am")).toMatchObject({ time: at(11, 45), problems: [] });
    expect(parseOrder("P 645pm")).toMatchObject({ time: at(18, 45), problems: [] });
    expect(parseOrder("P 6 am")).toMatchObject({ time: at(6, 0), problems: [] });
  });

  it("avoids duplicating a pie when staff say the style or size in full", () => {
    const order = parseOrder("P plain / Mp white pie / Gluten free pizza / 2 large pies / 2 birch beers / 2 fountains");
    expect(order.items.map(toShorthand)).toEqual(["P", "Mp white yy", "Gf", "2 P", "2 Birch beers", "2 Fountains"]);
    expect(order).toMatchObject({ problems: [], name: undefined, price: { amount: 12600 } });
    expect(parseOrder("P half pep half plain").price.amount).toBe(3100);
    expect(parseOrder("P s").items.map(toShorthand)).toEqual(["P s"]);
    expect(parseOrder("P pep plain").problems.length).toBeGreaterThan(0);
  });

  it("keeps requests legible without making them names, times or extra pies", () => {
    const order = parseOrder("Gluten-free pie half pep half sge no cheese well done / My Pie ws no mush / P ww half no sge (cut in 10) Booth");
    expect(order.items.map(toShorthand)).toEqual(["Gf ½ pep ½ sge wd no chz", "Mp ws no mush yy", "P ww cut in 10 ½ no sge"]);
    expect(order).toMatchObject({ time: undefined, problems: [], name: "Booth", price: { amount: 8000 } });
    expect(parseOrder("P light pep").items.map(toShorthand)).toEqual(["P pep light pep"]);
    expect(parseOrder("P oc no garlic").items.map(toShorthand)).toEqual(["P oc no g"]);
    expect(parseOrder("P white extra garlic").items.map(toShorthand)).toEqual(["P white yy extra garlic"]);
  });

  it.each([
    "P 6:74", "P 5:4", "P 12345", "P 615 715 Jones", "P 6:15 / Mp 7:15 Jones", "P b1 b2", "P b5", "P (609) 555-01",
    "P 6095550100 6095550101", "P $30 $40", "P $28.999", "P 2 P", "0 P", "P no cheeze", "P 1/2", "P pepp Jones",
    "P pep pep", "P ½ pep ½ sge ½ mush", "P ww bw", "P extra cheese no cheese", "P / (cut into 8)",
  ])("asks staff to fix %s rather than guessing", (text) => {
    expect(parseOrder(text).problems.length).toBeGreaterThan(0);
  });
});

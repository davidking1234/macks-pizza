import { describe, expect, it } from "vitest";
import { entryLines, parseOrder, toShorthand } from "./shorthand";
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

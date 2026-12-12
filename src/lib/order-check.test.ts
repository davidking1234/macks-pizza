import { describe, expect, it } from "vitest";
import { setHalfStyles, setWholeStyle } from "./cart";
import { newPie, type PieItem } from "./order";
import { checkItems } from "./order-check";
import { priceOrder } from "./pricing";
import { defaultSettings } from "./settings";

const validate = (pie: PieItem, ...soldOut: string[]) => checkItems([pie], "pickup", { ...defaultSettings, soldOut });

describe("sold-out ingredients", () => {
  it("checks both whole and half specials, including when the customer reorders", () => {
    const whole = setWholeStyle(newPie("large"), "boardwalk");
    const half = setHalfStyles(newPie("myPie"), "traditional", "boardwalk");
    for (const pie of [whole, half]) {
      expect(() => validate(pie, "Mushrooms")).toThrow(/Mushrooms/);
      const without = { ...pie, without: ["Mushrooms"] };
      expect(validate(without, "Mushrooms")).toEqual([without]);
      expect(() => validate({ ...without, toppings: [{ name: "Mushrooms", portion: "right" }] }, "Mushrooms")).toThrow(/Mushrooms/);
      expect(() => validate(without, "boardwalk")).toThrow(/Boardwalk/);
    }
  });

  it("checks implicit white toppings and requests even without a charged topping", () => {
    const white = setWholeStyle(newPie("large"), "white");
    expect(() => validate(white, "Garlic")).toThrow(/Garlic/);
    expect(() => validate(white, "Ricotta Cheese")).toThrow(/Ricotta Cheese/);
    const excluded = { ...white, garlic: false, options: ["No ricotta"] };
    expect(validate(excluded, "Garlic", "Ricotta Cheese")).toEqual([excluded]);
    expect(() => validate({ ...excluded, options: ["Extra garlic"] }, "Garlic")).toThrow(/Garlic/);
    expect(() => validate(setHalfStyles(white, "traditional", "white"), "Garlic")).toThrow(/Garlic/);
  });
});

it("prices whole garlic on a mixed pie from the actual halves", () => {
  const pie = setHalfStyles(newPie("large"), "white", "traditional");
  const checked = validate({ ...pie, base: "white", toppings: [{ name: "Garlic", portion: "whole" }] });
  expect(checked[0]).toMatchObject({ base: "red" });
  expect(priceOrder(checked).amount).toBe(3500);
});

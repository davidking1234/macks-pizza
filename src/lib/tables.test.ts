import { describe, expect, it } from "vitest";
import { tableCode, tableName } from "./tables";

describe("tables", () => {
  it("knows the sixteen tables and nothing else", () => {
    for (const letter of ["b", "t", "c", "o"]) for (const number of [1, 2, 3, 4]) expect(tableCode(`${letter}${number}`)).toBe(`${letter}${number}`);
    expect(tableCode("B2")).toBe("b2");
    expect(tableCode(" o4 ")).toBe("o4");
    for (const wrong of ["b5", "b0", "x1", "b12", "counter", "", undefined]) expect(tableCode(wrong)).toBeUndefined();
  });

  it("names them for the customer", () => {
    expect(tableName("b2")).toBe("Booth B2");
    expect(tableName("t3")).toBe("Table T3");
    expect(tableName("c1")).toBe("Table C1");
    expect(tableName("o4")).toBe("Outside table O4");
    expect(tableName("counter")).toBe("Counter");
    expect(tableName(undefined)).toBe("Counter");
  });
});

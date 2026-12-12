import { describe, expect, it } from "vitest";
import { isComing, orderProgress } from "./order-status";

const order = (pies: number, inOven: number, out: number, more: Partial<Parameters<typeof isComing>[0]> = {}) => ({
  kind: "pickup" as const,
  status: "open" as const,
  date: "2027-07-09",
  progress: { pies, inOven, out },
  ...more,
});

describe("order progress", () => {
  it("starts as received", () => {
    expect(orderProgress(order(2, 0, 0))).toMatchObject({ step: 0, line: expect.stringContaining("We have your order") });
    expect(orderProgress(order(1, 0, 0, { kind: "dineIn" }))).toEqual({ step: 0, line: "The kitchen has your order." });
  });

  it("counts pies in the oven and out", () => {
    expect(orderProgress(order(1, 1, 0)).line).toBe("Your pie is in the oven.");
    expect(orderProgress(order(3, 2, 0)).line).toBe("2 pies in the oven, of 3 pies.");
    expect(orderProgress(order(3, 1, 1))).toEqual({ step: 1, line: "1 pie in the oven, 1 out, of 3 pies." });
    expect(orderProgress(order(2, 0, 1)).line).toBe("1 out, of 2 pies.");
  });

  it("does not promise that sides are packed when pies are out", () => {
    const mixed = order(1, 0, 1, { items: [{ item: { type: "pie" } }, { item: { type: "simple" } }] });
    expect(orderProgress(mixed)).toMatchObject({ step: 1, line: expect.stringContaining("rest of your order") });
    expect(isComing(mixed, "2027-07-09")).toBe(true);
    expect(orderProgress(order(0, 0, 0)).line).not.toContain("oven");
  });

  it("is ready when every pie is out or staff say it is done", () => {
    expect(orderProgress(order(2, 0, 2))).toEqual({ step: 2, line: "Out of the oven and ready to pick up." });
    expect(orderProgress(order(1, 0, 1, { kind: "walkIn" })).line).toBe("Out of the oven and ready.");
    expect(orderProgress(order(1, 0, 1, { kind: "dineIn" })).line).toBe("Your order is ready. Enjoy!");
    expect(orderProgress(order(0, 0, 0, { status: "done" }))).toEqual({ step: 2, line: "Your order was handed over. Enjoy!" });
    // A salad on its own has no pies to wait for, and is not ready until staff say so.
    expect(orderProgress(order(0, 0, 0)).step).toBe(0);
  });
});

describe("orders still to come", () => {
  it("are open orders for today or later that are not ready yet", () => {
    expect(isComing(order(1, 0, 0), "2027-07-09")).toBe(true);
    expect(isComing(order(1, 1, 0, { date: "2027-07-12" }), "2027-07-09")).toBe(true);
    expect(isComing(order(1, 0, 0, { date: "2027-07-08" }), "2027-07-09")).toBe(false);
    expect(isComing(order(1, 0, 1), "2027-07-09")).toBe(false);
    expect(isComing(order(1, 0, 0, { status: "cancelled" }), "2027-07-09")).toBe(false);
    expect(isComing(order(1, 0, 0, { status: "done" }), "2027-07-09")).toBe(false);
  });
});

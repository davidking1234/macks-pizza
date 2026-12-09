import { describe, expect, it } from "vitest";
import {
  assignPickupTime,
  availablePickupBlocks,
  defaultTimingSettings as settings,
  findPickupMinute,
  formatTime,
  inPersonTime,
  type BoardEntry,
  type PickupRequest,
} from "./pickup-times";

/** 5:15pm -> 1035 */
const pm = (hour: number, minute: number) => (hour + 12) * 60 + minute;

function request(overrides: Partial<PickupRequest> = {}): PickupRequest {
  return {
    now: pm(4, 30),
    pies: 1,
    entries: [],
    settings,
    lastBlock: pm(8, 0),
    ...overrides,
  };
}

const pickup = (time: number, pies: number): BoardEntry => ({ time, pies, kind: "pickup" });

describe("pickup minute within a block", () => {
  it("gives the first minute of an empty block", () => {
    expect(findPickupMinute(pm(5, 15), request())).toBe(pm(5, 15));
  });

  it("gives the next minute when the first is taken", () => {
    const entries = [pickup(pm(5, 15), 2)];
    expect(findPickupMinute(pm(5, 15), request({ entries }))).toBe(pm(5, 16));
  });

  it("closes a block that has reached the maximum (12 pies at 5:01, 8 at 5:02)", () => {
    const entries = [pickup(pm(5, 1), 12), pickup(pm(5, 2), 8)];
    expect(findPickupMinute(pm(5, 0), request({ entries }))).toBeNull();
    expect(findPickupMinute(pm(5, 5), request({ entries }))).toBe(pm(5, 5));
  });

  it("will not let an order push a block past the maximum (18 pies, then 4 more)", () => {
    const entries = [pickup(pm(5, 0), 18)];
    expect(findPickupMinute(pm(5, 0), request({ entries, pies: 4 }))).toBeNull();
    expect(findPickupMinute(pm(5, 0), request({ entries, pies: 2 }))).toBe(pm(5, 1));
  });

  it("shares a minute when all five are taken but the block is under the minimum", () => {
    const entries = [0, 1, 2, 3, 4].map((m) => pickup(pm(5, 5 + m), 1));
    expect(findPickupMinute(pm(5, 5), request({ entries }))).toBe(pm(5, 5));
  });

  it("shares the least loaded minute", () => {
    const entries = [
      pickup(pm(5, 5), 3),
      pickup(pm(5, 6), 2),
      pickup(pm(5, 7), 1),
      pickup(pm(5, 8), 2),
      pickup(pm(5, 9), 2),
    ];
    expect(findPickupMinute(pm(5, 5), request({ entries }))).toBe(pm(5, 7));
  });

  it("stops sharing once the block reaches the minimum", () => {
    const entries = [0, 1, 2, 3, 4].map((m) => pickup(pm(5, 5 + m), 3));
    expect(findPickupMinute(pm(5, 5), request({ entries }))).toBeNull();
  });

  it("counts dine-in and walk-in pies toward the maximum", () => {
    const entries: BoardEntry[] = [
      { time: pm(5, 1), pies: 12, kind: "dineIn" },
      { time: pm(5, 2), pies: 8, kind: "walkIn" },
    ];
    expect(findPickupMinute(pm(5, 0), request({ entries }))).toBeNull();
  });

  it("does not treat a dine-in order as holding a pickup minute", () => {
    const entries: BoardEntry[] = [{ time: pm(5, 15), pies: 2, kind: "dineIn" }];
    expect(findPickupMinute(pm(5, 15), request({ entries }))).toBe(pm(5, 15));
  });

  it("refuses a block staff have closed", () => {
    expect(findPickupMinute(pm(5, 15), request({ closedBlocks: [pm(5, 15)] }))).toBeNull();
  });

  it("refuses an order larger than a whole block", () => {
    expect(findPickupMinute(pm(5, 15), request({ pies: 21 }))).toBeNull();
  });
});

describe("ten minute lead time", () => {
  it("offers nothing sooner than ten minutes from now", () => {
    const blocks = availablePickupBlocks(request({ now: pm(5, 2) }));
    expect(blocks[0]).toBe(pm(5, 10));
    expect(findPickupMinute(pm(5, 10), request({ now: pm(5, 2) }))).toBe(pm(5, 12));
  });

  it("skips a block whose remaining minutes are all taken and offers the next", () => {
    const entries = [pickup(pm(5, 13), 16), pickup(pm(5, 14), 1)];
    const blocks = availablePickupBlocks(request({ now: pm(5, 3), entries }));
    expect(blocks[0]).toBe(pm(5, 15));
  });

  it("stops at the last block of the night", () => {
    const blocks = availablePickupBlocks(request({ now: pm(7, 40), lastBlock: pm(8, 0) }));
    expect(blocks).toEqual([pm(7, 50), pm(7, 55), pm(8, 0)]);
  });
});

describe("assigning the time when the order is placed", () => {
  it("keeps the chosen block when it still has room", () => {
    const entries = [pickup(pm(5, 15), 1)];
    expect(assignPickupTime(pm(5, 15), request({ entries }))).toEqual({
      time: pm(5, 16),
      movedToLaterBlock: false,
    });
  });

  it("moves to the next block when the chosen one filled up meanwhile", () => {
    const entries = [pickup(pm(5, 15), 20)];
    expect(assignPickupTime(pm(5, 15), request({ entries }))).toEqual({
      time: pm(5, 20),
      movedToLaterBlock: true,
    });
  });

  it("returns nothing when the rest of the night is full", () => {
    const entries = [pickup(pm(7, 55), 20), pickup(pm(8, 0), 20)];
    const req = request({ now: pm(7, 40), entries, lastBlock: pm(8, 0) });
    expect(assignPickupTime(pm(7, 55), req)).toBeNull();
  });
});

describe("dine-in and walk-in", () => {
  it("slots in-person orders ten minutes out even when the block is full", () => {
    expect(inPersonTime(pm(5, 7), settings)).toBe(pm(5, 17));
  });
});

describe("formatTime", () => {
  it("shows the pickup number the way staff say it", () => {
    expect(formatTime(pm(5, 5))).toBe("5:05");
    expect(formatTime(11 * 60 + 35)).toBe("11:35");
    expect(formatTime(12 * 60 + 30)).toBe("12:30");
  });
});

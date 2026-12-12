import { describe, it, expect } from "vitest";
import { defaultTimingSettings, pickupNumber, type BoardEntry } from "./pickup-times";
import { staffQuote, type ScheduleDay } from "./staff-schedule";
import { isDay, parseClock, restaurantTime } from "./time";

const date = "2027-07-09";
const day: ScheduleDay = {
  date, now: { date, minutes: 1110 }, timing: defaultTimingSettings,
  hours: { open: 690, close: 1260 }, window: { firstBlock: 695, lastBlock: 1255 },
};
const pickup = (time: number, pies = 1): BoardEntry => ({ kind: "pickup", time, pies });

describe("one phone promise for the complete order", () => {
  it("gives 640 at 6:30 and 657 when that is the last unused number in the first eligible block", () => {
    expect(staffQuote(day, [], "pickup", 1).time).toBe(1120);
    const entries = [1120, 1125, 1130].map(m => pickup(m, 20)).concat([1135, 1136, 1138, 1139].map(m => pickup(m)));
    const quote = staffQuote(day, entries, "pickup", 3);
    expect(pickupNumber(quote.time!)).toBe("657");
    expect(quote.shared).toBe(false);
  });
  it("uses the lightest pickup minute and warns, then stops sharing at 15", () => {
    const entries = [3, 2, 1, 4, 3].map((n, index) => pickup(1120 + index, n));
    expect(staffQuote(day, entries, "pickup", 3)).toMatchObject({ time: 1122, shared: true });
    expect(staffQuote(day, [...entries, pickup(1122, 2)], "pickup", 1)).toMatchObject({ time: 1125, shared: false });
  });
  it("uses restaurant clock minutes, including the second before a change", () => {
    for (const [time, expected] of [["22:30:00", 1120], ["22:30:59", 1120], ["22:31:00", 1121]] as const) {
      const now = restaurantTime(new Date(`${date}T${time}Z`));
      expect(staffQuote({ ...day, now }, [], "pickup", 1).time).toBe(expected);
    }
    expect(staffQuote({ ...day, now: { date, minutes: 1113 } }, [pickup(1123)], "pickup", 1).time).toBe(1124);
  });
  it("honors opening and the very last minute, even with a shortened final block", () => {
    const at = (minutes: number) => ({ ...day, now: { date, minutes } });
    expect(staffQuote(at(630), [], "pickup", 1).time).toBe(695);
    expect(staffQuote(at(1249), [], "pickup", 1).time).toBe(1259);
    expect(staffQuote(at(1250), [], "pickup", 1).time).toBeUndefined();
    expect(staffQuote({ ...at(1248), hours: { open: 690, close: 1258 } }, [], "pickup", 1).time).toBeUndefined();
    expect(staffQuote(at(1250), [], "walkIn", 1).problem).toMatch(/closing/);
    expect(isDay("2027-02-29")).toBe(false);
    expect(parseClock("17:61")).toBeUndefined();
  });
});

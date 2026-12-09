import { describe, expect, it } from "vitest";
import { hoursLines } from "./hours";
import { defaultSettings } from "./settings";

describe("opening hours on the website", () => {
  it("joins days that keep the same hours", () => {
    expect(hoursLines(defaultSettings.weeklyHours)).toEqual([
      { days: "Monday – Thursday", hours: "11:30am – 8:00pm" },
      { days: "Friday & Saturday", hours: "11:30am – 9:00pm" },
      { days: "Sunday", hours: "11:30am – 8:00pm" },
    ]);
  });

  it("shows closed days and a week that is all the same", () => {
    const open = { open: 16 * 60, close: 20 * 60 };
    expect(hoursLines([open, null, null, null, null, open, open])).toEqual([
      { days: "Monday – Thursday", hours: "Closed" },
      { days: "Friday – Sunday", hours: "4:00pm – 8:00pm" },
    ]);
    expect(hoursLines(Array(7).fill(open))).toEqual([{ days: "Every day", hours: "4:00pm – 8:00pm" }]);
  });
});

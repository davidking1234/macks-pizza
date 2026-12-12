import { describe, expect, it } from "vitest";
import { estimate, pickupWindowLabel } from "./PickupEstimate";

const day = { date: "2027-07-09", blocks: [1135], firstMinute: 1137 };

describe("pickup estimates", () => {
  it("quotes the first free minute using restaurant time, while offering the authorized window at checkout", () => {
    expect(estimate({ open: true, now: 1110, days: [day] })).toBe("Estimated pickup · 6:57 PM (about 27 min)");
    expect(pickupWindowLabel(1135, day)).toBe("6:55–6:59 PM");
  });

  it("clips the first label at the lead boundary and the last before closing", () => {
    expect(pickupWindowLabel(1135, { ...day, earliestMinute: 1137 })).toBe("6:57–6:59 PM");
    expect(pickupWindowLabel(1135, { ...day, lastMinute: 1137 })).toBe("6:55–6:57 PM");
    expect(pickupWindowLabel(1135, { ...day, earliestMinute: 1139 })).toBe("6:59 PM");
  });

  it("names the next service day and never gives a wait for a pause", () => {
    const days = [{ date: "2027-07-08", blocks: [] }, day];
    expect(estimate({ open: true, now: 1110, days })).toBe("Next pickup · Fri, Jul 9 at 6:57 PM");
    expect(estimate({ open: false, days, message: "Call the shop." })).toBe("Call the shop.");
    expect(estimate({ open: true, days: [] })).toMatch(/No pickup times/);
  });
});

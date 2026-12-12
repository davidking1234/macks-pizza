import { describe, expect, it } from "vitest";
import { previewPhoneConfirmation } from "./phone-confirmation";
import { parseOrder } from "./shorthand";

const ticket = {
  id: "test-ticket", date: "2027-07-09", source: "staff", kind: "pickup", status: "open", priceUnsure: false,
  time: 18 * 60 + 57, total: 5100, paid: false, phone: "6095550100",
  items: parseOrder("P half pep (cut in 10) / 2 salads").items,
} as const;
const permission = { orderId: ticket.id, phone: ticket.phone, agreed: true, suppressed: false };

describe("local text rehearsal", () => {
  it("summarizes the pickup for a caller without including personal details", () => {
    expect(previewPhoneConfirmation(ticket, permission)).toBe(
      "Mack's Pizza of Stone Harbor. Pickup #657 on Fri, Jul 9 at 6:57 PM. 1 pie, 2 salads. $51 due. Give your number and name. Reply STOP to unsubscribe.",
    );
    expect(previewPhoneConfirmation({ ...ticket, paid: true }, permission)).toContain("$51 paid.");
  });

  it("cannot infer permission from a callback, another order or a previous phone number", () => {
    expect(previewPhoneConfirmation(ticket)).toBeNull();
    for (const change of [{ agreed: false }, { suppressed: true }, { orderId: "older-order" }, { phone: "6095550101" }]) {
      expect(previewPhoneConfirmation(ticket, { ...permission, ...change })).toBeNull();
    }
  });

  it("skips unresolved, simulated, canceled and non-phone tickets", () => {
    const changes: Partial<Parameters<typeof previewPhoneConfirmation>[0]>[] = [
      { priceUnsure: true }, { note: "practice" }, { status: "pending" }, { status: "cancelled" }, { status: "done" },
      { source: "online" }, { kind: "walkIn" }, { kind: "dineIn" }, { items: [] }, { date: "2027-02-30" },
    ];
    for (const change of changes) expect(previewPhoneConfirmation({ ...ticket, ...change }, permission)).toBeNull();
  });

  it("shortens a long summary while keeping pickup, money and opt-out details", () => {
    const items = parseOrder("12 P / 10 salads / 10 waters").items;
    const text = previewPhoneConfirmation({ ...ticket, items, total: 46600 }, permission);
    expect(text).toContain("32 items. $466 due.");
    expect(text).toMatch(/^Mack's Pizza.*#657.*Reply STOP to unsubscribe\.$/);
    expect(text!.length).toBeLessThanOrEqual(160);
  });
});

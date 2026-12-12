/**
 * How a customer's order is getting on, in words for the confirmation page
 * and the account page.
 */

import type { CustomerOrder } from "./customer-api";

type Progress = Pick<CustomerOrder, "kind" | "status" | "progress"> & { items?: { item: { type: string } }[] };

/** Where an order has got to: 0 received, 1 in the oven, 2 ready, with a line that says so. */
export function orderProgress(order: Progress): { step: 0 | 1 | 2; line: string } {
  const { pies, inOven, out } = order.progress;
  const pieWord = (count: number) => (count === 1 ? "pie" : "pies");
  if (order.status === "done") return { step: 2, line: "Your order was handed over. Enjoy!" };
  if (pies > 0 && out === pies) {
    if (order.items?.some(line => line.item.type !== "pie")) {
      return { step: 1, line: "Your pizza is out of the oven. Check with us for the rest of your order." };
    }
    if (order.kind === "dineIn") return { step: 2, line: "Your order is ready. Enjoy!" };
    return { step: 2, line: order.kind === "pickup" ? "Out of the oven and ready to pick up." : "Out of the oven and ready." };
  }
  if (inOven > 0 || out > 0) {
    if (pies === 1) return { step: 1, line: "Your pie is in the oven." };
    const parts = [inOven > 0 ? `${inOven} ${pieWord(inOven)} in the oven` : "", out > 0 ? `${out} out` : ""].filter(Boolean);
    return { step: 1, line: `${parts.join(", ")}, of ${pies} pies.` };
  }
  if (pies === 0) return { step: 0, line: "The kitchen has your order." };
  if (order.kind === "pickup") return { step: 0, line: "We have your order. It goes in the oven shortly before your pickup time." };
  return { step: 0, line: "The kitchen has your order." };
}

/**
 * True for an order still to come: placed for today or later, not cancelled,
 * and not yet ready. `today` is the restaurant's date, "2027-07-09".
 */
export function isComing(order: Progress & Pick<CustomerOrder, "date">, today: string): boolean {
  if (order.status !== "open" || order.date < today) return false;
  return orderProgress(order).step < 2;
}

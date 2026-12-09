/**
 * Describes order items in plain words for customers ("Large Pie, half
 * Pepperoni, well done"). The kitchen's shorthand is in `shorthand.ts`.
 */

import { drinks, salads, sizes, specialtyPies } from "@/data/menu";
import type { HalfStyle, OrderItem, PieItem } from "./order";

function styleName(style: HalfStyle | undefined, pie: PieItem): string {
  if (style?.specialty) return specialtyPies.find((entry) => entry.id === style.specialty)?.name ?? "Specialty";
  return (style?.base ?? pie.base) === "white" ? "White" : "Traditional";
}

/** The first line: size and kind of pie. */
export function itemTitle(item: OrderItem): string {
  if (item.type === "slice") return "Slice";
  if (item.type === "simple") {
    const name = [...salads, ...drinks].find((entry) => entry.id === item.itemId)?.name ?? item.itemId;
    return item.detail ? `${name} (${item.detail})` : name;
  }
  const size = sizes.find((entry) => entry.id === item.size)?.name ?? "Pie";
  if (item.left || item.right) return `${size}: half ${styleName(item.left, item)}, half ${styleName(item.right, item)}`;
  if (item.specialty) {
    const name = specialtyPies.find((entry) => entry.id === item.specialty)?.name ?? "Specialty";
    return `${size}: ${name}${item.specialty === "crest" && item.base === "white" ? " (white)" : ""}`;
  }
  return `${size}: ${item.base === "white" ? "White" : "Traditional"}`;
}

/** Everything else about the item, one short phrase each. */
export function itemDetails(item: OrderItem): string[] {
  if (item.type === "slice") return [...item.toppings, ...item.notes];
  if (item.type === "simple") return [...item.notes];
  const details: string[] = [];
  const names = (portion: string) => item.toppings.filter((topping) => topping.portion === portion).map((topping) => topping.name);
  const whole = names("whole");
  const left = names("left");
  const right = names("right");
  if (whole.length > 0) details.push(whole.join(", "));
  if (left.length > 0) details.push(`First half: ${left.join(", ")}`);
  if (right.length > 0) details.push(`Second half: ${right.join(", ")}`);
  for (const name of item.without) details.push(`No ${name}`);
  if (item.garlic === false) details.push("No garlic");
  if (item.seasoning === false) details.push("No seasoning");
  details.push(...item.options, ...item.notes.map((note) => `"${note}"`));
  return details;
}

export function describeItem(item: OrderItem): string {
  const count = item.quantity > 1 ? `${item.quantity} x ` : "";
  const details = itemDetails(item);
  return count + itemTitle(item) + (details.length > 0 ? ` (${details.join("; ")})` : "");
}

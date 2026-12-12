/**
 * Local rehearsal only. No sender, endpoint, credentials, queue or network.
 * Supply the accepted ticket and separate, order-specific permission.
 * Neither callback information nor a previous order is permission to text.
 */
import type { BoardOrder } from "./board";
import { pieCount, type OrderItem } from "./order";
import { pickupNumber } from "./pickup-times";
import { formatMoney } from "./pricing";
import { formatClock, formatDayShort, isDay } from "./time";

type Ticket = Pick<BoardOrder, "id" | "source" | "kind" | "time" | "phone" | "status" | "total" | "paid" | "priceUnsure" | "note"> & {
  date: string;
  items: OrderItem[];
};

interface TextPermission {
  orderId: string;
  phone: string;
  agreed: boolean;
  suppressed: boolean;
}

function countLabel(count: number, one: string, many: string) {
  return count + " " + (count === 1 ? one : many);
}

/** Keep free text, names, table codes and private links out of a lock-screen preview. */
export function previewPhoneConfirmation(order: Ticket, permission?: TextPermission): string | null {
  if (!permission?.agreed || permission.suppressed !== false || permission.orderId !== order.id || permission.phone !== order.phone) return null;
  if (!order.phone || !/^\d{10}$/.test(order.phone) || order.note === "practice") return null;
  if (order.kind !== "pickup" || order.source !== "staff" || order.status !== "open" || order.priceUnsure) return null;
  if (!isDay(order.date) || !Number.isInteger(order.time) || order.time < 0 || order.time >= 1440) return null;
  if (!order.items.length || !Number.isSafeInteger(order.total) || order.total < 0) return null;

  const pies = pieCount(order.items);
  let salads = 0;
  let other = 0;
  for (const item of order.items) {
    if (item.type === "pie") continue;
    if (item.type === "simple" && item.itemId === "caesar") salads += item.quantity;
    else other += item.quantity;
  }
  const summary = [
    pies && countLabel(pies, "pie", "pies"),
    salads && countLabel(salads, "salad", "salads"),
    other && countLabel(other, "other item", "other items"),
  ].filter(Boolean).join(", ");
  const intro = `Mack's Pizza of Stone Harbor. Pickup #${pickupNumber(order.time)} on ${formatDayShort(order.date)} at ${formatClock(order.time)}.`;
  const details = `${formatMoney(order.total)} ${order.paid ? "paid" : "due"}. Give your number and name. Reply STOP to unsubscribe.`;
  const text = `${intro} ${summary}. ${details}`;
  if (text.length <= 160) return text;
  const short = `${intro} ${countLabel(pies + salads + other, "item", "items")}. ${details}`;
  return short.length <= 160 ? short : null;
}

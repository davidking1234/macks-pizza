/**
 * Emails to customers. Every email is saved in the `emails` table, where
 * staff can read it on the Emails screen. `email-send.ts` sends them once
 * the email service is connected.
 */

import { site } from "@/data/site";
import { describeItem } from "@/lib/describe";
import { glutenFreeNotice, hasGlutenFree } from "@/lib/order-check";
import type { OrderItem } from "@/lib/order";
import { formatMoney } from "@/lib/pricing";
import { formatClock, formatDay } from "@/lib/time";
import type { Db } from "./db";

export async function saveEmail(
  sql: Db,
  email: { to: string; subject: string; body: string; orderId?: string },
): Promise<void> {
  await sql`
    insert into emails (to_email, subject, body_text, order_id)
    values (${email.to}, ${email.subject}, ${email.body}, ${email.orderId ?? null})`;
}

export interface EmailOrder {
  id: string;
  code: string;
  date: string;
  time: number;
  name: string;
  email: string;
  items: OrderItem[];
  subtotal: number;
  tip: number;
  total: number;
  kind: "pickup" | "dineIn" | "walkIn";
  table?: string;
  manageUrl: string;
}

const signature = `Mack's Pizza of Stone Harbor\n${site.address.street}, ${site.address.cityStateZip}\n${site.phone.display}`;

export function confirmationEmail(order: EmailOrder, cancelCutoffMinutes: number): { subject: string; body: string } {
  const when = `${formatClock(order.time)} on ${formatDay(order.date)}`;
  const lines = order.items.map((item) => `  ${describeItem(item)}`).join("\n");
  const money = [`Total: ${formatMoney(order.total)}${order.tip > 0 ? ` (includes ${formatMoney(order.tip)} tip)` : ""}`, "Paid by card. Prices include sales tax."];
  const where =
    order.kind === "pickup"
      ? `Your pickup number is ${formatClock(order.time).replace(/ [AP]M$/, "")}.\n\nPlease give that number when you collect, not just your name. Your order will be ready at ${when}.`
      : order.kind === "dineIn"
        ? `We are making your order now and will bring it to table ${order.table?.toUpperCase()}.`
        : `We are making your order now. It should be ready at the counter around ${formatClock(order.time)}.`;
  const hours = Math.round(cancelCutoffMinutes / 60);
  const cancel =
    order.kind === "pickup"
      ? `\nNeed to cancel? You can cancel online for a full refund until ${cancelCutoffMinutes >= 120 ? `${hours} hours` : `${cancelCutoffMinutes} minutes`} before your pickup time:\n${order.manageUrl}\nAfter that, please call us.\n`
      : "";
  const gluten = hasGlutenFree(order.items) ? `\nGluten free pies: ${glutenFreeNotice}\n` : "";
  return {
    subject:
      order.kind === "pickup"
        ? `Your Mack's order: pickup number ${formatClock(order.time).replace(/ [AP]M$/, "")}`
        : "Your Mack's order",
    body: `Hi ${order.name},\n\nThank you for your order.\n\n${where}\n\n${lines}\n\n${money.join("\n")}\n${cancel}${gluten}\n${signature}\n`,
  };
}

export function cancelledEmail(order: EmailOrder, refundCents: number, paidByCard = false): { subject: string; body: string } {
  const refund =
    refundCents > 0
      ? `We have refunded ${formatMoney(refundCents)} to your card. It can take a few days to show on your statement.`
      : paidByCard
        ? "Your card payment had already been refunded."
        : "You were not charged.";
  return {
    subject: "Your Mack's order was cancelled",
    body: `Hi ${order.name},\n\nYour order for ${formatClock(order.time)} on ${formatDay(order.date)} has been cancelled.\n\n${refund}\n\nQuestions? Call us at ${site.phone.display}.\n\n${signature}\n`,
  };
}

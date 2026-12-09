"use client";

/**
 * The card form at checkout. Which form is shown depends on how this site
 * takes payment: a pretend card on the practice site, Square's own card form
 * when Square is connected, or a note to call when payment is not set up.
 *
 * The checkout asks for `getSource()` when the customer places the order and
 * sends what comes back to the server. Card numbers never touch our server:
 * Square's form turns the card into a one-time code.
 */

import { useImperativeHandle, type Ref } from "react";
import type { PaymentConfig } from "@/lib/customer-api";
import { site } from "@/data/site";
import PracticeCardForm from "./PracticeCardForm";
import SquareCardForm from "./SquareCardForm";
import { Notice } from "./ui";

export type CardSource = { sourceId: string; problem?: undefined } | { sourceId?: undefined; problem: string };

export interface CardHandle {
  /** What to send the server as `sourceId`, or what is wrong with the card details. */
  getSource: () => Promise<CardSource>;
}

function PaymentOff({ ref }: { ref: Ref<CardHandle> }) {
  useImperativeHandle(ref, () => ({
    getSource: async () => ({ problem: `Online payment is not set up yet. Please call us at ${site.phone.display} to order.` }),
  }));
  return (
    <Notice tone="warning">
      Online payment is not set up yet. To order, please call{" "}
      <a href={site.phone.href} className="whitespace-nowrap underline">
        {site.phone.display}
      </a>
      .
    </Notice>
  );
}

export default function CardForm({ payment, ref }: { payment: PaymentConfig; ref: Ref<CardHandle> }) {
  if (payment.mode === "practice") return <PracticeCardForm ref={ref} />;
  if ((payment.mode === "square" || payment.mode === "square-sandbox") && payment.applicationId && payment.locationId) {
    return (
      <SquareCardForm ref={ref} sandbox={payment.mode === "square-sandbox"} applicationId={payment.applicationId} locationId={payment.locationId} />
    );
  }
  return <PaymentOff ref={ref} />;
}

/** True when this site can take a card at all. */
export function canPayByCard(payment: PaymentConfig): boolean {
  return payment.mode === "practice" || ((payment.mode === "square" || payment.mode === "square-sandbox") && Boolean(payment.applicationId && payment.locationId));
}

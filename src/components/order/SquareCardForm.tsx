"use client";

/**
 * Square's own card form (the Square Web Payments SDK). Square draws the card
 * boxes inside the page, so card numbers go straight to Square and never to
 * our server. When the order is placed, Square swaps the card for a one-time
 * code, which the server uses to take the payment.
 *
 * Flow, from Square's documentation:
 *   1. load square.js (test mode and live mode have different addresses)
 *   2. window.Square.payments(applicationId, locationId)
 *   3. payments.card(), then card.attach(element)
 *   4. on submit, card.tokenize(): status "OK" gives `token`, anything else gives `errors`
 *
 * Tried on the practice site in Square's test mode on December 9, 2026: the
 * form loaded and a test card paid for an order. Not yet tried on real phones.
 */

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { site } from "@/data/site";
import type { CardHandle } from "./CardForm";
import { Notice } from "./ui";

interface SquareTokenResult {
  status: string;
  token?: string;
  errors?: { message?: string }[];
}

interface SquareCard {
  attach: (target: HTMLElement | string) => Promise<void>;
  tokenize: () => Promise<SquareTokenResult>;
  destroy: () => Promise<unknown>;
}

interface SquareGlobal {
  payments: (applicationId: string, locationId: string) => { card: () => Promise<SquareCard> };
}

declare global {
  interface Window {
    Square?: SquareGlobal;
  }
}

const SANDBOX_SCRIPT = "https://sandbox.web.squarecdn.com/v1/square.js";
const LIVE_SCRIPT = "https://web.squarecdn.com/v1/square.js";

const loading = new Map<string, Promise<void>>();

/** Adds Square's script to the page once, however many times the form is shown. */
function loadSquare(src: string): Promise<void> {
  let promise = loading.get(src);
  if (!promise) {
    promise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading.delete(src);
        script.remove();
        reject(new Error("Square's card form did not load."));
      };
      document.head.appendChild(script);
    });
    loading.set(src, promise);
  }
  return promise;
}

const LOAD_PROBLEM = `We could not load the card form. Please check your connection and refresh the page, or call us at ${site.phone.display}.`;

interface Props {
  ref: Ref<CardHandle>;
  /** True for Square's test mode, which never charges a real card. */
  sandbox: boolean;
  applicationId: string;
  locationId: string;
}

export default function SquareCardForm({ ref, sandbox, applicationId, locationId }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const card = useRef<SquareCard | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let stopped = false;
    let made: SquareCard | undefined;
    (async () => {
      await loadSquare(sandbox ? SANDBOX_SCRIPT : LIVE_SCRIPT);
      if (stopped) return;
      if (!window.Square || !holder.current) throw new Error("Square's card form is not available.");
      made = await window.Square.payments(applicationId, locationId).card();
      if (stopped) {
        void made.destroy().catch(() => undefined);
        return;
      }
      await made.attach(holder.current);
      card.current = made;
      setState("ready");
    })().catch((error) => {
      console.error(error);
      if (!stopped) setState("failed");
    });
    return () => {
      stopped = true;
      card.current = null;
      void made?.destroy().catch(() => undefined);
    };
  }, [sandbox, applicationId, locationId]);

  useImperativeHandle(ref, () => ({
    getSource: async () => {
      if (!card.current) return { problem: LOAD_PROBLEM };
      try {
        const result = await card.current.tokenize();
        if (result.status === "OK" && result.token) return { sourceId: result.token };
        const messages = (result.errors ?? []).map((entry) => entry.message).filter(Boolean);
        return { problem: messages.length > 0 ? messages.join(" ") : "Please check the card details and try again." };
      } catch (error) {
        console.error(error);
        return { problem: "We could not read the card. Please check the details and try again." };
      }
    },
  }));

  return (
    <div>
      {sandbox && (
        <Notice className="mb-3">
          Practice site. This is Square&rsquo;s test mode, so no real card is ever charged. Pay with test card{" "}
          <b className="whitespace-nowrap">4111 1111 1111 1111</b>, any expiration date in the future, CVV <b>111</b> and any ZIP code.
        </Notice>
      )}
      {state === "failed" && <Notice tone="problem">{LOAD_PROBLEM}</Notice>}
      {state === "loading" && <p className="italic text-charcoal/70">Loading the card form…</p>}
      {/* Square draws the card number, expiry, security code and ZIP boxes in here. */}
      <div ref={holder} className="min-h-24" />
    </div>
  );
}

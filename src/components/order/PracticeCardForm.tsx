"use client";

/**
 * The pretend card form on the practice site. Nothing typed here goes to a
 * bank: the server approves the test card and declines the "declined" one.
 */

import { useImperativeHandle, useState, type Ref } from "react";
import { cardDigits, cardProblem, spaceCardNumber, tidyExpiry } from "@/lib/cart";
import type { CardHandle } from "./CardForm";
import { Button, Field, Figure, Notice } from "./ui";

const APPROVED = "4111 1111 1111 1111";
const DECLINED = "4000 0000 0000 0002";

export default function PracticeCardForm({ ref }: { ref: Ref<CardHandle> }) {
  const [card, setCard] = useState({ number: "", expiry: "", cvc: "", zip: "" });

  useImperativeHandle(
    ref,
    () => ({
      getSource: async () => {
        const problem = cardProblem(card);
        return problem ? { problem } : { sourceId: `practice:${cardDigits(card.number)}` };
      },
    }),
    [card],
  );

  const fill = (number: string) => setCard({ number, expiry: "12/30", cvc: "111", zip: "08247" });

  return (
    <div>
      <Notice>
        <strong>Practice site.</strong> Use test card <span className="inline-block"><Figure>{APPROVED}</Figure>.</span> No real card is ever charged.
      </Notice>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button look="secondary" compact onClick={() => fill(APPROVED)}>
          Fill in the test card
        </Button>
        <Button look="secondary" compact onClick={() => fill(DECLINED)}>
          Fill in the &ldquo;declined&rdquo; test card
        </Button>
      </div>
      <div className="mt-4 grid grid-cols-6 gap-3">
        <Field
          className="col-span-6"
          label="Card number"
          inputMode="numeric"
          autoComplete="off"
          placeholder={APPROVED}
          value={card.number}
          onChange={(number) => setCard({ ...card, number: spaceCardNumber(number) })}
        />
        <Field
          className="col-span-6 sm:col-span-2"
          label="Expiration date"
          inputMode="numeric"
          autoComplete="off"
          placeholder="MM/YY"
          value={card.expiry}
          onChange={(expiry) => setCard({ ...card, expiry: tidyExpiry(expiry) })}
        />
        <Field
          className="col-span-3 sm:col-span-2"
          label="CVC"
          inputMode="numeric"
          autoComplete="off"
          placeholder="123"
          maxLength={4}
          value={card.cvc}
          onChange={(cvc) => setCard({ ...card, cvc: cvc.replace(/\D/g, "") })}
        />
        <Field
          className="col-span-3 sm:col-span-2"
          label="ZIP"
          inputMode="numeric"
          autoComplete="off"
          placeholder="08247"
          maxLength={5}
          value={card.zip}
          onChange={(zip) => setCard({ ...card, zip: zip.replace(/\D/g, "") })}
        />
      </div>
    </div>
  );
}

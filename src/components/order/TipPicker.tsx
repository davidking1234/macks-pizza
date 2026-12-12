"use client";

/** The tip at checkout. Nothing is chosen to begin with, and no choice means no tip. */

import { percentTip, tipAmount, type TipChoice } from "@/lib/cart";
import { formatMoney } from "@/lib/pricing";
import { Choice, Field } from "./ui";

interface Props {
  percents: number[];
  subtotal: number;
  choice: TipChoice;
  onChange: (choice: TipChoice) => void;
}

export default function TipPicker({ percents, subtotal, choice, onChange }: Props) {
  const { problem } = tipAmount(choice, subtotal);
  return (
    <fieldset>
      <legend className="font-heading text-xl font-bold text-navy">Add a tip?</legend>
      <p className="mt-1 text-base text-charcoal/75">Tips are optional and go to the staff.</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {percents.map((percent) => (
          <Choice
            key={percent}
            type="radio"
            name="tip"
            checked={choice.kind === "percent" && choice.percent === percent}
            onChange={() => onChange({ kind: "percent", percent })}
            className="flex-col justify-center text-center max-sm:px-1"
          >
            <span className="font-heading font-bold">{percent}%</span>
            <span className="font-heading text-base tabular-nums opacity-85">{formatMoney(percentTip(subtotal, percent))}</span>
          </Choice>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Choice
          type="radio"
          name="tip"
          checked={choice.kind === "custom"}
          onChange={() => onChange({ kind: "custom", text: "" })}
          className="justify-center text-center"
        >
          Custom amount
        </Choice>
        <Choice type="radio" name="tip" checked={choice.kind === "none"} onChange={() => onChange({ kind: "none" })} className="justify-center text-center">
          No tip
        </Choice>
      </div>
      {choice.kind === "custom" && (
        <Field
          className="mt-3"
          label="Tip amount in dollars"
          inputMode="decimal"
          autoComplete="off"
          placeholder="5.00"
          value={choice.text}
          onChange={(text) => onChange({ kind: "custom", text })}
          problem={problem}
        />
      )}
    </fieldset>
  );
}

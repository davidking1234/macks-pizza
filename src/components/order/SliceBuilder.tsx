"use client";

/** Builds a slice order. Slices are sold in the restaurant only. */

import { useId, useState } from "react";
import { extraToppingPrice, slices, toppings } from "@/data/menu";
import { cleanNotes, NOTE_LENGTH, noteProblem } from "@/lib/cart";
import type { SliceItem } from "@/lib/order";
import { formatMoney, priceItem } from "@/lib/pricing";
import { Button, Field, Figure, Money, Notice, OrderPage, PageTitle, Panel, PanelTitle, Stepper, Tick } from "./ui";

interface Props {
  initial: SliceItem;
  editing: boolean;
  soldOut: string[];
  onSave: (slice: SliceItem) => void;
  onCancel: () => void;
}

export default function SliceBuilder({ initial, editing, soldOut, onSave, onCancel }: Props) {
  const [slice, setSlice] = useState<SliceItem>(initial);
  const [note, setNote] = useState(initial.notes[0] ?? "");
  const toppingsTitle = useId();
  const gone = new Set(soldOut);
  const noteIssue = noteProblem(note);
  const toppingGone = slice.toppings.find((name) => gone.has(name));
  const blocked = Boolean(noteIssue) || Boolean(toppingGone);

  function toggle(name: string, on: boolean) {
    const others = slice.toppings.filter((entry) => entry !== name);
    setSlice({ ...slice, toppings: on ? [...others, name] : others });
  }

  return (
    <OrderPage narrow>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!blocked) onSave({ ...slice, notes: cleanNotes([note]) });
        }}
      >
        <Button look="quiet" className="-ml-3 px-3" onClick={onCancel}>
          <span aria-hidden>&larr;</span> Back
        </Button>
        <PageTitle>{editing ? "Change your slice" : "Slice"}</PageTitle>
        <p className="mt-2">
          <Figure>{formatMoney(slices[0].price)}</Figure> a slice. Toppings are <Figure>{formatMoney(extraToppingPrice.slice.whole)}</Figure> each.
        </p>

        <div className="mt-6 space-y-5">
          <Panel>
            <PanelTitle id={toppingsTitle}>Toppings</PanelTitle>
            <div className="mt-2 grid gap-x-6 sm:grid-cols-2" role="group" aria-labelledby={toppingsTitle}>
              {toppings.map((name) => (
                <Tick key={name} checked={slice.toppings.includes(name)} disabled={gone.has(name) && !slice.toppings.includes(name)} onChange={(on) => toggle(name, on)}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span>{name}</span>
                    <span className="text-base text-charcoal/75">
                      {gone.has(name) ? "Sold out today" : <Figure>+{formatMoney(extraToppingPrice.slice.whole)}</Figure>}
                    </span>
                  </span>
                </Tick>
              ))}
            </div>
            <Field
              className="mt-4"
              label="Note for the kitchen (optional)"
              value={note}
              onChange={setNote}
              maxLength={NOTE_LENGTH}
              autoComplete="off"
              problem={noteIssue}
            />
          </Panel>

          {toppingGone && <Notice tone="problem">Sorry, {toppingGone} is sold out today. Please take it off to carry on.</Notice>}

          <Panel className="flex items-center justify-between gap-4">
            <PanelTitle>How many?</PanelTitle>
            <Stepper value={slice.quantity} onChange={(quantity) => setSlice({ ...slice, quantity })} label="slices" />
          </Panel>
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-navy/20 bg-cream/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <p className="leading-tight">
              <span className="block text-sm uppercase tracking-widest">Price</span>
              <Money cents={priceItem(slice).amount} className="inline-block min-w-20 text-2xl font-bold" />
            </p>
            <Button type="submit" className="flex-1 sm:flex-none sm:px-10" disabled={blocked}>
              {editing ? "Save changes" : "Add to order"}
            </Button>
          </div>
        </div>
      </form>
    </OrderPage>
  );
}

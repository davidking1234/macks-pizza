"use client";

/**
 * Builds one pie: size, kind (or two different halves), toppings, requests,
 * a note and how many. The price shown is worked out with the same rules the
 * server uses when the order is placed.
 */

import { useEffect, useId, useRef, useState } from "react";
import { basePies, extraToppingPrice, sizes, specialtyPies, toppings, type SizeId } from "@/data/menu";
import {
  finishPie,
  halfStyles,
  hasHalves,
  includedToppings,
  NOTE_LENGTH,
  noteProblem,
  requestsFor,
  setCrestWhite,
  setHalfStyles,
  setTopping,
  setWhiteExtra,
  setWholeStyle,
  setWithout,
  stylePrice,
  toggleOption,
  toppingCost,
  toppingPortion,
  whiteExtras,
  wholeStyle,
  type StyleId,
} from "@/lib/cart";
import type { PieItem, Portion } from "@/lib/order";
import { soldOutIngredient } from "@/lib/order-check";
import { formatMoney, priceItem } from "@/lib/pricing";
import { site } from "@/data/site";
import GlutenFreeNotice from "./GlutenFreeNotice";
import { Button, Choice, Eyebrow, Field, Figure, Money, Notice, OrderPage, PageTitle, Panel, PanelTitle, SelectField, Stepper, Tick } from "./ui";

const MAX_TOPPINGS = 12;
const portions: { id: Portion; label: string }[] = [
  { id: "whole", label: "Whole pie" },
  { id: "left", label: "1st half" },
  { id: "right", label: "2nd half" },
];

interface Props {
  initial: PieItem;
  /** True when changing a pie that is already in the order. */
  editing: boolean;
  soldOut: string[];
  /** The most of this pie the order can still take, or null when there is no limit. */
  room: number | null;
  onSave: (pie: PieItem) => void;
  onCancel: () => void;
}

export default function PieBuilder({ initial, editing, soldOut, room, onSave, onCancel }: Props) {
  const [pie, setPie] = useState<PieItem>(initial);
  const [note, setNote] = useState(initial.notes[0] ?? "");
  // The pie was chosen on the menu, so the long list of kinds stays folded away until it is asked for.
  const [choosingKind, setChoosingKind] = useState(false);
  const kinds = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (choosingKind) kinds.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, [choosingKind]);
  const toppingsTitle = useId();
  const gone = new Set(soldOut);

  const halves = hasHalves(pie);
  const whole = wholeStyle(pie);
  const half = halfStyles(pie);
  const included = includedToppings(pie);
  const requests = requestsFor(pie);
  const extras = whiteExtras(pie);
  const toppingPrices = extraToppingPrice[pie.size];
  const price = priceItem(pie).amount;
  const maxQuantity = Math.min(20, room ?? 20);
  const noteIssue = noteProblem(note);
  const sizeGone = gone.has(pie.size);
  const styleGone = (halves ? [half.left, half.right] : [whole]).find((style) => gone.has(style));
  const toppingGone = soldOutIngredient(pie, gone);
  const blocked = Boolean(noteIssue) || sizeGone || Boolean(styleGone) || Boolean(toppingGone);
  const toppingsFull = pie.toppings.length >= MAX_TOPPINGS;
  const cooking = pie.options.find((option) => requests.cooking.includes(option)) ?? "";
  const cutting = pie.options.find((option) => requests.cutting.includes(option)) ?? "";

  const styleChoices: { id: StyleId; name: string; detail: string }[] = [
    ...basePies.map((entry) => ({ id: entry.id, name: entry.name.replace(" Pie", ""), detail: entry.description })),
    ...specialtyPies.map((entry) => ({ id: entry.id, name: entry.name, detail: entry.toppings.join(", ") })),
  ];
  const styleName = (id: StyleId) => styleChoices.find((entry) => entry.id === id)?.name ?? "Pie";
  const showKinds = halves || choosingKind || Boolean(styleGone);

  function chooseOne(group: string[], option: string) {
    let next = pie;
    for (const entry of group) if (pie.options.includes(entry)) next = toggleOption(next, entry, false);
    setPie(option ? toggleOption(next, option, true) : next);
  }

  function save() {
    if (blocked) return;
    onSave(finishPie({ ...pie, notes: [note], quantity: Math.max(1, Math.min(pie.quantity, maxQuantity)) }));
  }

  const styleTile = (entry: (typeof styleChoices)[number]) => (
    <Choice
      key={entry.id}
      type="radio"
      name="style"
      checked={whole === entry.id}
      disabled={gone.has(entry.id)}
      onChange={() => setPie(setWholeStyle(pie, entry.id))}
      className="items-start justify-between gap-3"
    >
      <span>
        <span className="block font-bold">{entry.name}</span>
        <span className="block text-base opacity-85">{gone.has(entry.id) ? "Sold out today" : entry.detail}</span>
      </span>
      <Money cents={stylePrice(entry.id, pie.size)} className="font-bold" />
    </Choice>
  );

  const halfSelect = (side: "left" | "right", label: string) => (
    <SelectField
      label={label}
      value={half[side]}
      onChange={(value) => setPie(side === "left" ? setHalfStyles(pie, value, half.right) : setHalfStyles(pie, half.left, value))}
    >
      <optgroup label="Pizza pie">
        {styleChoices.slice(0, 2).map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Mack's Specials">
        {styleChoices.slice(2).map((entry) => (
          <option key={entry.id} value={entry.id} disabled={gone.has(entry.id)}>
            {entry.name}
            {gone.has(entry.id) ? " (sold out)" : ""}
          </option>
        ))}
      </optgroup>
    </SelectField>
  );

  return (
    <OrderPage narrow>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Button look="quiet" className="-ml-3 px-3" onClick={onCancel}>
          <span aria-hidden>&larr;</span> Back
        </Button>
        <PageTitle>{editing ? "Change your pie" : "Build your pie"}</PageTitle>

        <div className="mt-6 space-y-5">
          <Panel>
            <fieldset>
              <legend className="font-heading text-xl font-bold text-navy">Size</legend>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {sizes.map((size) => (
                  <Choice
                    key={size.id}
                    type="radio"
                    name="size"
                    checked={pie.size === size.id}
                    disabled={gone.has(size.id)}
                    onChange={() => setPie({ ...pie, size: size.id as SizeId })}
                    className="justify-between gap-3 sm:flex-col sm:items-start sm:justify-start sm:gap-1"
                  >
                    <span>
                      <span className="block font-bold">{size.name}</span>
                      <span className="block text-base opacity-85">{gone.has(size.id) ? "Sold out today" : size.detail}</span>
                    </span>
                    <Money cents={priceItem({ ...pie, size: size.id, quantity: 1 }).amount} className="text-lg font-bold" />
                  </Choice>
                ))}
              </div>
            </fieldset>
            {pie.size === "glutenFree" && <GlutenFreeNotice className="mt-3" />}
          </Panel>

          <Panel>
            {showKinds ? (
              <div ref={kinds}>
                <fieldset>
                  <legend className="font-heading text-xl font-bold text-navy">Kind of pie</legend>
                  <div className="mt-3 grid min-w-0 grid-cols-2 gap-2">
                    <Choice type="radio" name="halves" checked={!halves} onChange={() => setPie(setWholeStyle(pie, half.left))} className="justify-center text-center">
                      One kind all over
                    </Choice>
                    <Choice
                      type="radio"
                      name="halves"
                      checked={halves}
                      onChange={() => setPie(setHalfStyles(pie, whole, whole === "traditional" ? "white" : "traditional"))}
                      className="justify-center text-center"
                    >
                      Two different halves
                    </Choice>
                  </div>
                </fieldset>

                {halves ? (
                  <div className="mt-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      {halfSelect("left", "First half")}
                      {halfSelect("right", "Second half")}
                    </div>
                    <p className="mt-3 text-base text-charcoal/75">Each half costs half of what that whole pie would. Specials are welcome on either half.</p>
                  </div>
                ) : (
                  <fieldset className="mt-4">
                    <legend className="sr-only">Which pie</legend>
                    <div className="grid gap-2 sm:grid-cols-2">{styleChoices.slice(0, 2).map(styleTile)}</div>
                    <Eyebrow className="mb-2 mt-5">Mack&rsquo;s Specials</Eyebrow>
                    <div className="grid gap-2 sm:grid-cols-2">{styleChoices.slice(2).map(styleTile)}</div>
                  </fieldset>
                )}
              </div>
            ) : (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <PanelTitle>Kind of pie</PanelTitle>
                  <p className="mt-2 text-lg font-bold leading-tight">{styleName(whole)}</p>
                  <p className="mt-1 text-base leading-snug text-charcoal/80">{styleChoices.find((entry) => entry.id === whole)?.detail}</p>
                </div>
                <Button look="secondary" className="min-h-11 shrink-0" onClick={() => setChoosingKind(true)} aria-label="Change the kind of pie, or make it two different halves">
                  Change
                </Button>
              </div>
            )}

            {!halves && whole === "crest" && (
              <Tick checked={pie.base === "white"} onChange={(white) => setPie(setCrestWhite(pie, white))} className="mt-3">
                Make it a white pie (no sauce)
              </Tick>
            )}
          </Panel>

          {included.length > 0 && (
            <Panel>
              <fieldset>
                <legend className="font-heading text-xl font-bold text-navy">Comes with</legend>
                <p className="mt-1 text-base text-charcoal/75">Uncheck anything you do not want.</p>
                <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
                  {included.map((name) => (
                    <Tick key={name} checked={!pie.without.includes(name)} onChange={(keep) => setPie(setWithout(pie, name, !keep))}>
                      {name}{gone.has(name) && <strong className="text-danger"> · Sold out</strong>}
                    </Tick>
                  ))}
                </div>
              </fieldset>
            </Panel>
          )}

          <Panel>
            <PanelTitle id={toppingsTitle}>Extra toppings</PanelTitle>
            <p className="mt-1 text-base text-charcoal/75">
              <Figure>{formatMoney(toppingPrices.whole)}</Figure> each on the whole pie, <Figure>{formatMoney(toppingPrices.half)}</Figure> on one half.
            </p>
            <ul className="mt-2 divide-y divide-navy/10" aria-labelledby={toppingsTitle}>
              {toppings.map((name) => {
                const portion = toppingPortion(pie, name);
                // A topping already on the pie can always be taken off, even if it has since sold out.
                const unavailable = portion === null && (gone.has(name) || toppingsFull);
                const cost = toppingCost(pie, name, portion ?? "whole");
                return (
                  <li key={name} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
                    <Tick
                      checked={portion !== null}
                      disabled={unavailable}
                      onChange={(on) => setPie(setTopping(pie, name, on ? "whole" : null))}
                      className="min-w-44 flex-1"
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span>{name}</span>
                        <span className={`text-base ${gone.has(name) && portion !== null ? "text-danger" : "text-charcoal/75"}`}>
                          {gone.has(name) ? "Sold out today" : cost === 0 ? "Included" : <Figure>+{formatMoney(cost)}</Figure>}
                        </span>
                      </span>
                    </Tick>
                    {portion !== null && (
                      <fieldset className="mb-2 flex min-w-0 w-full gap-1 sm:mb-0 sm:w-auto">
                        <legend className="sr-only">Where to put {name}</legend>
                        {portions.map((entry) => (
                          <Choice
                            key={entry.id}
                            type="radio"
                            name={`portion-${name}`}
                            checked={portion === entry.id}
                            onChange={() => setPie(setTopping(pie, name, entry.id))}
                            className="min-h-11 min-w-0 flex-1 justify-center px-1 text-center text-base leading-tight sm:px-3 sm:whitespace-nowrap"
                          >
                            {entry.label}
                          </Choice>
                        ))}
                      </fieldset>
                    )}
                  </li>
                );
              })}
            </ul>
            {toppingsFull && <p className="mt-2 text-base text-charcoal/75">That is as many toppings as one pie can hold.</p>}
          </Panel>

          <Panel>
            <PanelTitle>Any requests?</PanelTitle>
            <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
              {requests.red.map((option) => (
                <Tick key={option} checked={pie.options.includes(option)} onChange={(on) => setPie(toggleOption(pie, option, on))}>
                  {option}
                </Tick>
              ))}
              {extras.garlic && (
                <Tick checked={pie.garlic === false} onChange={(off) => setPie(setWhiteExtra(pie, "garlic", !off))}>
                  No garlic
                </Tick>
              )}
              {extras.seasoning && (
                <Tick checked={pie.seasoning === false} onChange={(off) => setPie(setWhiteExtra(pie, "seasoning", !off))}>
                  No seasoning
                </Tick>
              )}
              {requests.white.map((option) => (
                <Tick key={option} checked={pie.options.includes(option)} onChange={(on) => setPie(toggleOption(pie, option, on))}>
                  {option}
                </Tick>
              ))}
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <SelectField label="How it is cooked" value={cooking} onChange={(option) => chooseOne(requests.cooking, option)}>
                <option value="">The usual way</option>
                {requests.cooking.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </SelectField>
              {requests.cutting.length > 0 && (
                <SelectField label="How it is cut" value={cutting} onChange={(option) => chooseOne(requests.cutting, option)}>
                  <option value="">The usual way</option>
                  {requests.cutting.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </SelectField>
              )}
            </div>
            <Field
              className="mt-4"
              label="Note for the kitchen (optional)"
              value={note}
              onChange={setNote}
              maxLength={NOTE_LENGTH}
              autoComplete="off"
              hint={`Up to ${NOTE_LENGTH} characters. For quarter toppings please call ${site.phone.display}.`}
              problem={noteIssue}
            />
          </Panel>

          {room !== null && pie.quantity >= maxQuantity && maxQuantity < 20 && (
            <Notice>
              That brings the order to the most pies we take online. For a bigger order please call{" "}
              <a href={site.phone.href} className="whitespace-nowrap underline">
                {site.phone.display}
              </a>
              .
            </Notice>
          )}
          {(sizeGone || styleGone) && (
            <Notice tone="problem">
              Sorry, {sizeGone ? sizes.find((size) => size.id === pie.size)?.name : styleName(styleGone!)} is sold out today. Please choose another.
            </Notice>
          )}
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-navy/20 bg-cream px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
          {toppingGone && <p role="alert" className="mb-2 text-base font-bold leading-tight text-danger">Sold out today – {toppingGone}. Leave it off or choose a different pie.</p>}
          <div className="flex items-center justify-between gap-3">
            <Stepper
              value={Math.min(pie.quantity, Math.max(maxQuantity, 1))}
              onChange={(quantity) => setPie({ ...pie, quantity })}
              max={maxQuantity}
              label={halves ? "pies" : styleName(whole)}
            />
            <Button type="submit" className="min-w-0 flex-1 justify-between px-2 text-base min-[380px]:px-4 min-[380px]:text-lg sm:max-w-xs sm:px-6" disabled={blocked}>
              <span>{editing ? "Save changes" : "Add to order"}</span>
              <Money cents={price} className="text-right font-bold" />
            </Button>
          </div>
        </div>
      </form>
    </OrderPage>
  );
}

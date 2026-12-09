"use client";

/**
 * The menu as a list of things to tap. Pies open the pie builder; salads and
 * drinks go straight in the order.
 */

import { useId, type ReactNode } from "react";
import { basePies, drinks, extraToppingPrice, salads, sizes, slices, specialtyPies, specialtyPrice, type PriceBySize, type SimpleItem } from "@/data/menu";
import { addLine, setLineQuantity, type CartLine, type StyleId } from "@/lib/cart";
import { sodaFlavours, type OrderingMode } from "@/lib/order-check";
import { formatMoney } from "@/lib/pricing";
import { site } from "@/data/site";
import { Button, Money, Notice, Stepper } from "./ui";

interface Props {
  mode: OrderingMode;
  soldOut: string[];
  lines: CartLine[];
  /** True when the order already has as many pies as an online order can. */
  piesFull: boolean;
  maxPies: number | null;
  onChange: (lines: CartLine[]) => void;
  onPie: (style: StyleId | "halves") => void;
  onSlice: () => void;
}

/** A part of the menu under its own heading. */
function MenuSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 className="flex items-center gap-4 text-2xl font-bold text-navy">
        <span id={id}>{title}</span>
        <span aria-hidden className="h-px flex-1 bg-navy/30" />
      </h2>
      {children}
    </section>
  );
}

function sizePrices(price: PriceBySize): string {
  return sizes.map((size) => `${size.name.replace(" Pie", "")} ${formatMoney(price[size.id])}`).join(" · ");
}

const tile =
  "flex min-h-20 w-full cursor-pointer flex-col rounded-lg border border-navy/15 bg-white p-4 text-left shadow-sm hover:border-navy hover:bg-sand focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-navy/15 disabled:hover:bg-white";

export default function OrderMenu({ mode, soldOut, lines, piesFull, maxPies, onChange, onPie, onSlice }: Props) {
  const gone = new Set(soldOut);
  const offered = (items: SimpleItem[]) => items.filter((item) => mode === "inPerson" || !item.inStoreOnly);

  function lineFor(itemId: string, detail?: string): CartLine | undefined {
    return lines.find((line) => line.item.type === "simple" && line.item.itemId === itemId && line.item.detail === detail);
  }

  function add(itemId: string, detail?: string) {
    const line = lineFor(itemId, detail);
    if (line) onChange(setLineQuantity(lines, line.id, line.item.quantity + 1));
    else onChange(addLine(lines, { type: "simple", quantity: 1, itemId, notes: [], ...(detail ? { detail } : {}) }));
  }

  /** "Add" until it is in the order, then minus and plus. The space it takes stays the same. */
  function adder(itemId: string, name: string, detail?: string) {
    const line = lineFor(itemId, detail);
    return (
      <div className="flex min-w-32 justify-end">
        {line ? (
          <Stepper value={line.item.quantity} min={0} onChange={(quantity) => onChange(setLineQuantity(lines, line.id, quantity))} label={name} />
        ) : (
          <Button look="secondary" className="min-h-11" disabled={gone.has(itemId)} onClick={() => add(itemId, detail)} aria-label={`Add ${name}`}>
            {gone.has(itemId) ? "Sold out" : "Add"}
          </Button>
        )}
      </div>
    );
  }

  function itemRows(items: SimpleItem[]) {
    return (
      <ul className="mt-3 divide-y divide-navy/10 rounded-lg border border-navy/15 bg-white px-4 shadow-sm">
        {offered(items).map((item) =>
          item.id === "two-liter" ? (
            <li key={item.id} className="py-3">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-lg font-bold">{item.name}</h3>
                <Money cents={item.price} className="font-bold" />
              </div>
              <ul className="mt-1">
                {sodaFlavours.map((flavour) => (
                  <li key={flavour} className="flex items-center justify-between gap-4 py-1">
                    <span>{flavour}</span>
                    {adder(item.id, `${item.name}, ${flavour}`, flavour)}
                  </li>
                ))}
              </ul>
            </li>
          ) : (
            <li key={item.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold leading-tight">{item.name}</h3>
                {item.description && <p className="mt-1 text-base leading-snug text-charcoal/80">{item.description}</p>}
                <Money cents={item.price} className="mt-1 block font-bold" />
              </div>
              {adder(item.id, item.name)}
            </li>
          ),
        )}
      </ul>
    );
  }

  return (
    <div className="space-y-10">
      <MenuSection title="Pizza">
        {piesFull && (
          <Notice className="mt-3">
            Your order has {maxPies} pies, the most we take in one online order. For a bigger order please call{" "}
            <a href={site.phone.href} className="whitespace-nowrap underline">
              {site.phone.display}
            </a>
            .
          </Notice>
        )}
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {basePies.map((pie) => (
            <li key={pie.id}>
              <button type="button" className={tile} disabled={piesFull} onClick={() => onPie(pie.id)}>
                <span className="font-heading text-xl font-bold">{pie.name}</span>
                <span className="mt-1 leading-snug">{pie.description}</span>
                <span className="mt-2 font-heading text-base tabular-nums text-navy">{sizePrices(pie.price)}</span>
              </button>
            </li>
          ))}
          <li className="sm:col-span-2">
            <button type="button" className={tile} disabled={piesFull} onClick={() => onPie("halves")}>
              <span className="font-heading text-xl font-bold">Half and Half</span>
              <span className="mt-1 leading-snug">Two different halves on one pie. Each half can be Traditional, White or one of Mack&rsquo;s Specials.</span>
            </button>
          </li>
        </ul>
      </MenuSection>

      <MenuSection title={<>Mack&rsquo;s Specials</>}>
        <p className="mt-3 font-heading text-base tabular-nums text-navy">{sizePrices(specialtyPrice)}</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {specialtyPies.map((pie) => (
            <li key={pie.id}>
              <button type="button" className={`${tile} h-full`} disabled={piesFull || gone.has(pie.id)} onClick={() => onPie(pie.id)}>
                <span className="font-heading text-xl font-bold">{pie.name}</span>
                <span className="mt-1 leading-snug">
                  {pie.tag && <em>{pie.tag}: </em>}
                  {pie.toppings.join(", ")}
                </span>
                {gone.has(pie.id) && <span className="mt-2 font-bold text-danger">Sold out today</span>}
              </button>
            </li>
          ))}
        </ul>
      </MenuSection>

      {mode === "inPerson" && (
        <MenuSection title="Slices">
          <button type="button" className={`${tile} mt-3`} disabled={gone.has("slice")} onClick={onSlice}>
            <span className="font-heading text-xl font-bold">{slices[0].name}</span>
            <span className="mt-1 leading-snug">Plain, or with any toppings at {formatMoney(extraToppingPrice.slice.whole)} each.</span>
            <span className="mt-2 font-heading text-base tabular-nums text-navy">{formatMoney(slices[0].price)}</span>
            {gone.has("slice") && <span className="mt-2 font-bold text-danger">Sold out right now</span>}
          </button>
        </MenuSection>
      )}

      <MenuSection title="Salad">
        {itemRows(salads)}
      </MenuSection>

      <MenuSection title="Drinks">
        {itemRows(drinks)}
      </MenuSection>

      <p className="text-center italic">All prices include sales tax.</p>
    </div>
  );
}

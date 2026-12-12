"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/pricing";
import GlutenFreeNotice from "./order/GlutenFreeNotice";
import {
  basePies,
  drinks,
  extraToppingPrice,
  salads,
  sizes,
  slices,
  specialtyPies,
  specialtyPrice,
  toppings,
  type SimpleItem,
  type SizeId,
  type SpecialtyPie,
} from "@/data/menu";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-4 text-3xl font-bold text-navy">
      {children}
      <span aria-hidden className="h-px flex-1 bg-navy/30" />
    </h2>
  );
}

function SpecialtyList({ pies }: { pies: SpecialtyPie[] }) {
  return (
    <ul className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-2">
      {pies.map((pie) => (
        <li key={pie.id}>
          <h4 className="font-heading text-xl leading-snug font-bold">{pie.name}</h4>
          <p className="mt-1 leading-snug text-pretty">
            {pie.tag && <em>{pie.tag} – </em>}
            {pie.toppings.join(", ")}
          </p>
        </li>
      ))}
    </ul>
  );
}

function ItemList({ items }: { items: SimpleItem[] }) {
  return (
    <ul className="mt-4 space-y-4">
      {items.map((item) => (
        <li key={item.id}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-lg font-bold text-balance sm:text-xl">{item.name}</h3>
            <p className="font-heading text-lg font-bold tabular-nums sm:text-xl">{formatMoney(item.price)}</p>
          </div>
          {item.description && <p className="mt-1 max-w-prose leading-snug text-pretty">{item.description}</p>}
        </li>
      ))}
    </ul>
  );
}

export default function MenuBoard() {
  const [sizeId, setSizeId] = useState<SizeId>("large");
  const size = sizes.find((s) => s.id === sizeId)!;
  const toppingPrice = extraToppingPrice[sizeId];
  const redPies = specialtyPies.filter((p) => p.base === "red");
  const whitePies = specialtyPies.filter((p) => p.base === "white");

  return (
    <div className="mx-auto max-w-4xl px-4 pb-12 sm:px-6 sm:pt-2">
      <div className="sticky top-0 z-10 -mx-4 border-b border-navy/15 bg-cream/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 sm:py-4">
        <p id="size-label" className="text-center text-sm uppercase tracking-widest">
          Choose a size to see prices
        </p>
        <div
          role="radiogroup"
          aria-labelledby="size-label"
          className="mx-auto mt-2 grid max-w-xl grid-cols-3 divide-x divide-navy/30 overflow-hidden rounded-md border border-navy bg-white"
        >
          {sizes.map((s) => (
            <label key={s.id} className="relative cursor-pointer text-navy hover:bg-sand">
              <input
                type="radio"
                name="menu-size"
                value={s.id}
                checked={s.id === sizeId}
                onChange={() => setSizeId(s.id)}
                className="peer absolute inset-0 size-full cursor-pointer opacity-0"
              />
              <span className="flex h-full min-h-12 items-center justify-center px-1 py-2 text-center text-base leading-tight peer-checked:bg-navy peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-4 forced-colors:peer-checked:underline sm:text-lg">
                {s.name}
              </span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-center text-base italic sm:text-lg">{size.detail}</p>
      </div>

      <section className="mt-5 sm:mt-8">
        <SectionHeading>Pizza Pie</SectionHeading>
        {sizeId === "glutenFree" && <GlutenFreeNotice className="mt-3" />}
        <ItemList items={[
          ...basePies.map((pie) => ({ ...pie, price: pie.price[sizeId] })),
          { id: "whole", name: "Extra topping, whole pie", price: toppingPrice.whole },
          { id: "half", name: "Extra topping, half pie", price: toppingPrice.half },
        ]} />
      </section>

      <section className="mt-14">
        <SectionHeading>Mack&rsquo;s Specials</SectionHeading>
        <p className="mt-4 text-xl text-pretty">
          {size.name} · <strong className="font-heading">{formatMoney(specialtyPrice[sizeId])}</strong> for any specialty pie
        </p>
        <p className="mt-2">For half and half, add half the price of each style. Extra toppings cost more.</p>
        <h3 className="mt-8 text-sm font-bold uppercase tracking-widest text-navy">
          Traditional Specialty Pies
        </h3>
        <p className="italic">Made with cheese and sauce unless requested white</p>
        <SpecialtyList pies={redPies} />
        <h3 className="mt-10 text-sm font-bold uppercase tracking-widest text-navy">
          White Specialty Pies
        </h3>
        <SpecialtyList pies={whitePies} />
      </section>

      <section className="mt-14">
        <SectionHeading>Toppings</SectionHeading>
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-base leading-snug text-pretty sm:grid-cols-3 sm:text-lg lg:grid-cols-4">
          {toppings.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>

      <section className="mt-14">
        <SectionHeading>Salad</SectionHeading>
        <ItemList items={salads} />
      </section>

      <section className="mt-14">
        <SectionHeading>Drinks</SectionHeading>
        <ItemList items={drinks} />
      </section>

      <section className="mt-14">
        <SectionHeading>At the Counter</SectionHeading>
        <ItemList items={[
          ...slices,
          { id: "slice-topping", name: "Extra topping per slice", price: extraToppingPrice.slice.whole },
        ]} />
      </section>

      <p className="mt-14 text-center italic">All prices include sales tax.</p>
    </div>
  );
}

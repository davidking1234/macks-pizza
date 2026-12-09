"use client";

import { useState } from "react";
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

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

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
          <h4 className="font-heading text-xl font-bold">{pie.name}</h4>
          <p>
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
        <li key={item.id} className="flex items-baseline justify-between gap-6">
          <div>
            <h3 className="text-xl font-bold">{item.name}</h3>
            {item.description && <p>{item.description}</p>}
          </div>
          <p className="font-heading text-xl font-bold">{dollars(item.price)}</p>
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
    <div className="mx-auto max-w-4xl px-6 py-12">
      <div className="sticky top-0 z-10 -mx-6 bg-cream/95 px-6 py-4 backdrop-blur">
        <p id="size-label" className="text-center text-sm uppercase tracking-widest">
          Choose a size to see prices
        </p>
        <div
          role="radiogroup"
          aria-labelledby="size-label"
          className="mx-auto mt-2 grid max-w-xl grid-cols-3 overflow-hidden rounded-md border border-navy"
        >
          {sizes.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === sizeId}
              onClick={() => setSizeId(s.id)}
              className={`px-2 py-2 text-center ${
                s.id === sizeId ? "bg-navy text-white" : "bg-white text-navy hover:bg-sand"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-center italic">{size.detail}</p>
      </div>

      <section className="mt-8">
        <SectionHeading>Pizza Pie</SectionHeading>
        <ul className="mt-4 space-y-4">
          {basePies.map((pie) => (
            <li key={pie.id} className="flex items-baseline justify-between gap-6">
              <div>
                <h3 className="text-xl font-bold">{pie.name}</h3>
                <p>{pie.description}</p>
              </div>
              <p className="font-heading text-xl font-bold">
                {dollars(pie.price[sizeId])}
              </p>
            </li>
          ))}
          {toppingPrice && (
            <li className="flex items-baseline justify-between gap-6">
              <h3 className="text-xl font-bold">Each Extra Topping</h3>
              <p className="font-heading text-xl font-bold">
                {dollars(toppingPrice.whole)}
              </p>
            </li>
          )}
        </ul>
      </section>

      <section className="mt-14">
        <SectionHeading>Mack&rsquo;s Specials</SectionHeading>
        <p className="mt-4 text-xl">
          Any specialty pie as a {size.name}:{" "}
          <strong className="font-heading">{dollars(specialtyPrice[sizeId])}</strong>
        </p>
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
        <ul className="mt-4 flex flex-wrap gap-2">
          {toppings.map((t) => (
            <li key={t} className="rounded-full border border-navy/40 bg-white px-4 py-1">
              {t}
            </li>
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
        <ItemList items={slices} />
        <p className="mt-2">
          Each extra topping on a slice {dollars(extraToppingPrice.slice.whole)}
        </p>
      </section>

      <p className="mt-14 text-center italic">All prices include sales tax.</p>
    </div>
  );
}

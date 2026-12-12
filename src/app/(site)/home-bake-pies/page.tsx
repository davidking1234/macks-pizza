import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = { title: "Home Bake Pies" };

const methods = [
  {
    name: "Air Fryer (Recommended)",
    steps: "Set to 350° on the air fry setting and place the pizza directly on the rack.",
    time: "5 – 7 mins",
  },
  {
    name: "Oven",
    steps: "Preheat the oven to 450° and place the pizza directly on the rack.",
    time: "7 – 10 mins",
  },
  {
    name: "Grill",
    steps: "Preheat the grill to 350° and place the pizza directly on the grill with the lid closed.",
    time: "7 – 10 mins",
  },
  {
    name: "Stove Top Pan",
    steps: "Place the pizza in a pan on medium heat, cover, and cook.",
    time: "7 – 10 mins",
  },
];

const notes = [
  "Cook until the cheese bubbles and the crust turns golden brown.",
  "Store for up to 5 days in the refrigerator or freeze for up to a month. Cooking instructions remain the same.",
  "Heating times may need to be adjusted for personal preference and oven types.",
];

export default function HomeBakePies() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-10 text-pretty sm:px-6 sm:py-16">
      <h1 className="text-3xl font-bold text-balance sm:text-5xl">Home Bake My Pies</h1>
      <p className="mt-4 text-xl">
        Choose one of these four ways to heat your vacuum-packed My Pie.
      </p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {methods.map((m) => (
          <li key={m.name} className="flex flex-col rounded-lg bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-xl font-bold text-balance text-navy">{m.name}</h2>
            <p className="mt-2 mb-3">{m.steps}</p>
            <p className="mt-auto font-bold">{m.time}</p>
          </li>
        ))}
      </ul>
      <Image
        src="/photos/pies.jpg"
        alt="Two Mack's pies, one plain and one with mushrooms and pepperoni"
        width={1080}
        height={1109}
        sizes="(min-width: 768px) 720px, 100vw"
        className="mt-10 aspect-[16/9] w-full rounded-lg object-cover"
      />
      <h2 className="mt-8 text-2xl font-bold sm:mt-12">Good to know</h2>
      <ul className="mt-4 list-disc space-y-2 pl-6">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

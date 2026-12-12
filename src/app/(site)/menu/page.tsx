import type { Metadata } from "next";
import Image from "next/image";
import MenuBoard from "@/components/MenuBoard";

export const metadata: Metadata = { title: "Our Menu" };

export default function MenuPage() {
  return (
    <>
      <section className="relative flex h-36 items-center justify-center overflow-hidden bg-charcoal text-white sm:h-64">
        <Image
          src="/photos/tossing-dough.jpg"
          alt="Tossing pizza dough in the kitchen at Mack's"
          fill
          priority
          sizes="100vw"
          className="object-cover opacity-50"
        />
        <h1 className="relative px-4 text-center text-4xl font-bold sm:text-6xl">Mack&rsquo;s Menu</h1>
      </section>
      <MenuBoard />
    </>
  );
}

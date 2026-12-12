import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/data/site";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-heading text-sm uppercase tracking-widest text-balance text-navy">{site.name}</p>
      <h1 className="mt-3 font-heading text-4xl font-bold text-balance">We could not find that page</h1>
      <p className="mt-4 max-w-md text-lg text-balance">The link may be old or mistyped. Try the home page or take a look at our menu.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-4">
        <Link href="/" className="rounded-md bg-navy px-6 py-3 font-heading font-bold text-white hover:bg-navy/85">
          Home
        </Link>
        <Link href="/menu" className="rounded-md border-2 border-navy px-6 py-3 font-heading font-bold text-navy hover:bg-navy hover:text-white">
          Menu
        </Link>
      </div>
    </main>
  );
}

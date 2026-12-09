"use client";

import { useEffect } from "react";
import { site } from "@/data/site";

/** Shown when a page breaks, so the customer still gets the phone number. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="font-heading text-4xl font-bold">Something went wrong</h1>
      <p className="mt-4 max-w-md text-lg">
        Sorry about that. Please try again, or call us at{" "}
        <a href={site.phone.href} className="font-bold text-navy underline">
          {site.phone.display}
        </a>
        .
      </p>
      <button type="button" onClick={reset} className="mt-8 rounded-md bg-navy px-6 py-3 font-heading font-bold text-white hover:bg-navy/85">
        Try again
      </button>
    </main>
  );
}

/**
 * The frame for the terms and privacy pages: a title, the date the words were
 * last changed, and numbered sections. The words are a careful draft for the
 * owners' lawyer to review; they describe what the system really does, so
 * change them when the system changes.
 */

import type { ReactNode } from "react";

export function LegalPage({ title, lead, updated, children }: { title: string; lead: ReactNode; updated: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-bold sm:text-5xl">{title}</h1>
      <p className="mt-4 text-xl">{lead}</p>
      <p className="mt-2 text-base text-charcoal/75">Last updated {updated}.</p>
      <ol className="mt-8 space-y-8">{children}</ol>
    </div>
  );
}

export function LegalSection({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li>
      <section className="space-y-3">
        <h2 className="text-2xl font-bold">
          {number}. {title}
        </h2>
        {children}
      </section>
    </li>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1 pl-6">{children}</ul>;
}

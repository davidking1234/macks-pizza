import type { Metadata } from "next";
import { site } from "@/data/site";

export const metadata: Metadata = { title: "Privacy" };

/** Plain-language privacy notice. Review with the owners before the season opens. */
export default function Privacy() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-bold sm:text-5xl">Privacy</h1>
      <p className="mt-4 text-xl">What {site.name} keeps when you order online, and why.</p>

      <div className="mt-8 space-y-8">
        <section>
          <h2 className="text-2xl font-bold">What we keep</h2>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            <li>Your name, phone number and email address, so we can make your order, hand it to the right person and reach you about it.</li>
            <li>What you ordered, when, and what you paid.</li>
            <li>If you create an account: your sign-in email and a scrambled form of your password that we cannot read.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-2xl font-bold">Card details</h2>
          <p className="mt-2">
            Card payments are taken by Square. Your card number goes straight to Square and is never seen or stored by us.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">What we do not do</h2>
          <p className="mt-2">
            We do not sell or share your details with anyone for advertising, and we do not send marketing email. We email you only about
            your orders.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">Cookies</h2>
          <p className="mt-2">
            The site uses one small cookie to keep you signed in if you have an account, and your browser remembers your cart. There are
            no advertising or tracking cookies.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">Your choices</h2>
          <p className="mt-2">
            You can order as a guest without an account. To see, correct or delete what we hold about you, call{" "}
            <a href={site.phone.href} className="underline">
              {site.phone.display}
            </a>{" "}
            or ask at the counter.
          </p>
        </section>
      </div>
    </div>
  );
}

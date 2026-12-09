import type { Metadata } from "next";
import { site } from "@/data/site";
import { glutenFreeNotice } from "@/lib/order-check";

export const metadata: Metadata = { title: "Ordering terms" };

/** Plain-language terms for online ordering. Review with the owners before the season opens. */
export default function Terms() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-bold sm:text-5xl">Ordering terms</h1>
      <p className="mt-4 text-xl">The short version of how ordering from {site.name} works.</p>

      <div className="mt-8 space-y-8">
        <section>
          <h2 className="text-2xl font-bold">Your pickup number</h2>
          <p className="mt-2">
            When you order for pickup you are given a time to the minute, such as 6:32. That time is your pickup number. Please give the
            number when you collect, not just your name. We make your pies to be ready at that time.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">Prices and payment</h2>
          <p className="mt-2">
            Prices include New Jersey sales tax. Online orders are paid by card when you place them. Card payments are handled by Square;
            we never see or keep your card number. Tips are optional and go to our staff.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">Changing or cancelling</h2>
          <p className="mt-2">
            You can cancel a pickup order online, for a full refund, up to the cut-off shown on your confirmation (normally two hours
            before your pickup time). After that we may already be making it, so please call us at{" "}
            <a href={site.phone.href} className="underline">
              {site.phone.display}
            </a>{" "}
            and we will do what we can. To change an order, call us.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">Late pickups</h2>
          <p className="mt-2">
            Pizza is best straight from the oven. If you are running late we will hold your order, but we cannot remake or refund an
            order because it was collected late.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">Allergies and gluten free pies</h2>
          <p className="mt-2">
            Our kitchen handles wheat, milk, and other allergens, and we cannot guarantee that any item is free of them. Gluten free pies:{" "}
            {glutenFreeNotice} If you have an allergy, please call us before you order.
          </p>
        </section>
        <section>
          <h2 className="text-2xl font-bold">If something is wrong</h2>
          <p className="mt-2">
            Tell us at the counter or call {site.phone.display} and we will put it right.
          </p>
        </section>
      </div>
    </div>
  );
}

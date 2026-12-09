import type { Metadata } from "next";
import { Suspense } from "react";
import OrderApp from "@/components/order/OrderApp";
import { Loading } from "@/components/order/ui";

export const metadata: Metadata = { title: "Order at the Counter", robots: { index: false, follow: false } };

/** Walk-in ordering from a phone at the counter. */
export default function CounterPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OrderApp where={{ kind: "walkIn" }} />
    </Suspense>
  );
}

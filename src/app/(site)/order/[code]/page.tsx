import type { Metadata } from "next";
import { Suspense } from "react";
import OrderStatus from "@/components/order/OrderStatus";
import { Loading } from "@/components/order/ui";

export const metadata: Metadata = { title: "Your Order", robots: { index: false, follow: false } };

/** The confirmation and "manage my order" page. `OrderStatus` reads the code from the address. */
export default function OrderStatusPage() {
  return (
    <Suspense fallback={<Loading>Finding your order…</Loading>}>
      <OrderStatus />
    </Suspense>
  );
}

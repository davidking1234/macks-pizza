import type { Metadata } from "next";
import { Suspense } from "react";
import OrderApp from "@/components/order/OrderApp";
import { Loading } from "@/components/order/ui";

export const metadata: Metadata = {
  title: "Order for Pickup",
  description: "Order Mack's pizza online and collect it at 83rd and 3rd in Stone Harbor.",
};

/** Online pickup ordering. The page is a shell; `OrderApp` asks the server what is open. */
export default function OrderPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OrderApp where={{ kind: "pickup" }} />
    </Suspense>
  );
}

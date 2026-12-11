import type { Metadata } from "next";
import { Suspense } from "react";
import OrderApp, { OrderFirstLook } from "@/components/order/OrderApp";
import { getOrderStart } from "@/server/site-status";

export const metadata: Metadata = {
  title: "Order for Pickup",
  description: "Order Mack's pizza online and collect it at 83rd and 3rd in Stone Harbor.",
};

/**
 * Online pickup ordering. The menu is in the page as it is sent, drawn from
 * what the settings said when the page was built, so it is on screen at once;
 * `OrderApp` then takes over and asks the server what is open right now.
 */
export default async function OrderPage() {
  const start = await getOrderStart();
  return (
    <Suspense fallback={<OrderFirstLook start={start} />}>
      <OrderApp where={{ kind: "pickup" }} start={start} />
    </Suspense>
  );
}

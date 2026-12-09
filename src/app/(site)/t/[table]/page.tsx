import type { Metadata } from "next";
import { Suspense } from "react";
import TableOrder from "@/components/order/TableOrder";
import { Loading } from "@/components/order/ui";

export const metadata: Metadata = { title: "Order at Your Table", robots: { index: false, follow: false } };

/** Where a table's QR code leads: `/t/b2`. `TableOrder` reads the table from the address. */
export default function TablePage() {
  return (
    <Suspense fallback={<Loading />}>
      <TableOrder />
    </Suspense>
  );
}

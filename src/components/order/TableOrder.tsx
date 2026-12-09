"use client";

/** Ordering from a phone at a table. The table comes from the QR code's address. */

import Link from "next/link";
import { useParams } from "next/navigation";
import { tableCode } from "@/lib/tables";
import OrderApp from "./OrderApp";
import { linkClass, Notice, OrderPage, PageTitle } from "./ui";

export default function TableOrder() {
  const params = useParams<{ table: string }>();
  const table = tableCode(params.table);
  if (!table) {
    return (
      <OrderPage narrow>
        <PageTitle>Order at Your Table</PageTitle>
        <Notice tone="warning" className="mt-6 text-lg">
          <p className="font-bold">We could not tell which table you are at.</p>
          <p className="mt-2">Please scan the code on your table again, or ask one of our staff and we will take your order.</p>
        </Notice>
        <p className="mt-6">
          <Link href="/menu" className={linkClass}>
            See our menu
          </Link>
        </p>
      </OrderPage>
    );
  }
  return <OrderApp where={{ kind: "dineIn", table }} />;
}

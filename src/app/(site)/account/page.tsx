import type { Metadata } from "next";
import AccountPage from "@/components/order/AccountPage";

export const metadata: Metadata = { title: "My Account", robots: { index: false, follow: false } };

export default function Account() {
  return <AccountPage />;
}

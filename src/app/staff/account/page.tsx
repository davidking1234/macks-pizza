import type { Metadata } from "next";
import Account from "@/components/staff/Account";

export const metadata: Metadata = { title: "My password" };

export default function AccountPage() {
  return <Account />;
}

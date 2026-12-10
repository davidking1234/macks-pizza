import type { Metadata } from "next";
import Emails from "@/components/staff/Emails";

export const metadata: Metadata = { title: "Emails" };

export default function EmailsPage() {
  return <Emails />;
}

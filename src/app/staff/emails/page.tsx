import type { Metadata } from "next";
import Emails from "@/components/staff/Emails";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Emails" };

export default function EmailsPage() {
  return (
    <StaffGate>
      <Emails />
    </StaffGate>
  );
}

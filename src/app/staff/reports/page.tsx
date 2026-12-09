import type { Metadata } from "next";
import Reports from "@/components/staff/Reports";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <StaffGate need="admin">
      <Reports />
    </StaffGate>
  );
}

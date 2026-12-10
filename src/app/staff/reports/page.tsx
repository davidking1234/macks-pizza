import type { Metadata } from "next";
import Reports from "@/components/staff/Reports";
import { Needs } from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <Needs role="admin">
      <Reports />
    </Needs>
  );
}

import type { Metadata } from "next";
import TableCodes from "@/components/staff/TableCodes";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Table codes" };

export default function TableCodesPage() {
  return (
    <StaffGate need="admin">
      <TableCodes />
    </StaffGate>
  );
}

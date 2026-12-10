import type { Metadata } from "next";
import TableCodes from "@/components/staff/TableCodes";
import { Needs } from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Table codes" };

export default function TableCodesPage() {
  return (
    <Needs role="admin">
      <TableCodes />
    </Needs>
  );
}

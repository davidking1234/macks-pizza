import type { Metadata } from "next";
import Orders from "@/components/staff/Orders";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <StaffGate>
      <Orders />
    </StaffGate>
  );
}

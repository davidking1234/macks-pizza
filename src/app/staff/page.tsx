import type { Metadata } from "next";
import Board from "@/components/staff/Board";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Order board" };

export default function BoardPage() {
  return (
    <StaffGate>
      <Board />
    </StaffGate>
  );
}

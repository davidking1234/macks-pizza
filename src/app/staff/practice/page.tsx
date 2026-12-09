import type { Metadata } from "next";
import Practice from "@/components/staff/Practice";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Practice night" };

export default function PracticePage() {
  return (
    <StaffGate>
      <Practice />
    </StaffGate>
  );
}

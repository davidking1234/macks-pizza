import type { Metadata } from "next";
import Logins from "@/components/staff/Logins";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Logins" };

export default function LoginsPage() {
  return (
    <StaffGate need="admin">
      <Logins />
    </StaffGate>
  );
}

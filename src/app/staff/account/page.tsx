import type { Metadata } from "next";
import Account from "@/components/staff/Account";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "My password" };

export default function AccountPage() {
  return (
    <StaffGate>
      <Account />
    </StaffGate>
  );
}

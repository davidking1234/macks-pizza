import type { Metadata } from "next";
import Logins from "@/components/staff/Logins";
import { Needs } from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Logins" };

export default function LoginsPage() {
  return (
    <Needs role="admin">
      <Logins />
    </Needs>
  );
}

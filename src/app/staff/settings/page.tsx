import type { Metadata } from "next";
import Settings from "@/components/staff/Settings";
import StaffGate from "@/components/staff/StaffGate";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <StaffGate>
      <Settings />
    </StaffGate>
  );
}

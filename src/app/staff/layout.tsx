import type { Metadata } from "next";
import "./staff.css";

export const metadata: Metadata = {
  title: { default: "Staff", template: "%s | Mack's staff" },
  robots: { index: false, follow: false },
};

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <div className="staff">{children}</div>;
}

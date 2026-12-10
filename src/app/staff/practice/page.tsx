import type { Metadata } from "next";
import Practice from "@/components/staff/Practice";

export const metadata: Metadata = { title: "Practice night" };

export default function PracticePage() {
  return <Practice />;
}

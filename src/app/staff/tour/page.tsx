import type { Metadata } from "next";
import TourPage from "@/components/staff/tour/TourPage";

export const metadata: Metadata = { title: "Tour" };

export default function Page() {
  return <TourPage />;
}

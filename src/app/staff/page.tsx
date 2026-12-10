import type { Metadata } from "next";
import Board from "@/components/staff/Board";

export const metadata: Metadata = { title: "Order board" };

export default function BoardPage() {
  return <Board />;
}

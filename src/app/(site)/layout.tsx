import type { Metadata } from "next";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { getSiteStatus } from "@/server/site-status";

/** The practice site stays out of search engines. */
export async function generateMetadata(): Promise<Metadata> {
  const status = await getSiteStatus();
  return status.practice ? { robots: { index: false, follow: false } } : {};
}

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}

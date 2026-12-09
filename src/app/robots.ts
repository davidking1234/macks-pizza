import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";
import { getSiteStatus } from "@/server/site-status";

/** Search engines may read the public pages of the real site, and nothing else. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const status = await getSiteStatus();
  if (status.practice) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/staff", "/api/", "/order/", "/account", "/t/", "/counter"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}

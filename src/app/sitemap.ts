import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

const pages = ["", "/menu", "/order", "/home-bake-pies", "/gallery", "/terms", "/privacy"];

export default function sitemap(): MetadataRoute.Sitemap {
  return pages.map((path) => ({ url: `${siteUrl()}${path}`, changeFrequency: "weekly", priority: path === "" ? 1 : 0.6 }));
}

/**
 * The address of this site, for links in emails, the sitemap and robots.txt.
 * Set NEXT_PUBLIC_SITE_URL once the real domain points here; until then
 * Vercel's own address for the project is used.
 */
export function siteUrl(): string {
  const set = process.env.NEXT_PUBLIC_SITE_URL;
  if (set) return set.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercel ? `https://${vercel}` : "http://localhost:3000";
}

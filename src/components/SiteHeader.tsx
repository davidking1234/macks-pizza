import Image from "next/image";
import Link from "next/link";
import { navLinks, site } from "@/data/site";
import { getSiteStatus } from "@/server/site-status";

export default async function SiteHeader() {
  const status = await getSiteStatus();
  return (
    <header>
      {status.practice && (
        <p className="bg-amber-400 px-4 py-1 text-center text-sm text-balance font-bold text-charcoal">
          Practice site. Orders here are pretend and no real card is ever charged.
        </p>
      )}
      {status.season.closed && status.season.banner && (
        <p className="bg-navy px-4 py-2 text-center text-balance wrap-anywhere text-cream">
          {status.season.banner}
        </p>
      )}
      <div className="bg-charcoal text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 gap-y-1 px-4 pt-2 pb-1 sm:gap-x-4 sm:px-6 sm:py-3">
          <Link href="/" aria-label={`${site.name} home`}>
            <Image
              src="/brand/logo-white.svg"
              alt={site.name}
              width={150}
              height={76}
              priority
              className="h-auto w-20 min-[360px]:w-24 sm:w-[150px]"
            />
          </Link>
          <nav aria-label="Main" className="order-3 w-full lg:order-none lg:w-auto">
            <ul className={`mx-auto flex flex-wrap justify-center gap-x-4 text-base sm:gap-x-6 sm:text-lg ${
              status.onlineOrdering ? "max-[30rem]:max-w-xs" : "max-[24rem]:max-w-60"
            }`}>
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="inline-flex min-h-10 items-center hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
              {status.onlineOrdering && (
                <li>
                  <Link href="/account" className="inline-flex min-h-10 items-center hover:underline">
                    My Account
                  </Link>
                </li>
              )}
            </ul>
          </nav>
          <div className="flex items-center gap-2 text-base whitespace-nowrap sm:gap-3 sm:text-lg">
            {status.onlineOrdering && (
              <Link href="/order" className="rounded-md bg-white px-3 py-2.5 font-bold text-navy hover:bg-sand sm:px-5">
                Order Online
              </Link>
            )}
            <a
              href={site.phone.href}
              className={
                status.onlineOrdering
                  ? "rounded-md border border-white/70 px-3 py-2.5 text-white hover:bg-white/10 sm:px-4"
                  : "rounded-md bg-white px-4 py-2.5 text-charcoal hover:bg-sand"
              }
            >
              Call<span className="hidden xl:inline"> {site.phone.display}</span>
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}

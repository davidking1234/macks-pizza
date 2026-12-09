import Image from "next/image";
import Link from "next/link";
import { navLinks, site } from "@/data/site";
import { getSiteStatus } from "@/server/site-status";

export default async function SiteHeader() {
  const status = await getSiteStatus();
  return (
    <header>
      {status.practice && (
        <p className="bg-amber-400 px-4 py-1 text-center text-sm font-bold text-charcoal">
          Practice site. Orders here are pretend and no real card is ever charged.
        </p>
      )}
      {status.season.closed && status.season.banner && (
        <p className="bg-navy px-4 py-2 text-center text-cream">
          {status.season.banner}
        </p>
      )}
      <div className="bg-charcoal text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 sm:gap-x-8 sm:px-6">
          <Link href="/" aria-label={`${site.name} home`}>
            <Image
              src="/brand/logo-white.svg"
              alt={site.name}
              width={150}
              height={76}
              priority
              className="h-auto w-24 sm:w-[150px]"
            />
          </Link>
          <nav aria-label="Main" className="order-3 w-full lg:order-none lg:w-auto">
            <ul className="flex flex-wrap justify-center gap-x-8 gap-y-2 text-lg">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
              {status.onlineOrdering && (
                <li>
                  <Link href="/account" className="hover:underline">
                    My Account
                  </Link>
                </li>
              )}
            </ul>
          </nav>
          <div className="flex items-center gap-2 whitespace-nowrap sm:gap-3">
            {status.onlineOrdering && (
              <Link href="/order" className="rounded-md bg-white px-3 py-2 font-bold text-navy hover:bg-sand sm:px-5">
                Order Online
              </Link>
            )}
            <a
              href={site.phone.href}
              className={
                status.onlineOrdering
                  ? "rounded-md border border-white/70 px-3 py-2 text-white hover:bg-white/10 sm:px-4"
                  : "rounded-md bg-white px-4 py-2 text-charcoal hover:bg-sand"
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

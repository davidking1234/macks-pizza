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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-3">
          <Link href="/" aria-label={`${site.name} home`}>
            <Image
              src="/brand/logo-white.svg"
              alt={site.name}
              width={150}
              height={76}
              priority
            />
          </Link>
          <nav aria-label="Main" className="order-3 w-full sm:order-none sm:w-auto">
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
                  <Link href="/order" className="font-bold hover:underline">
                    Order Online
                  </Link>
                </li>
              )}
              {status.onlineOrdering && (
                <li>
                  <Link href="/account" className="hover:underline">
                    My Account
                  </Link>
                </li>
              )}
            </ul>
          </nav>
          <a
            href={site.phone.href}
            className="rounded-md bg-white px-4 py-2 text-charcoal hover:bg-sand"
          >
            Call<span className="hidden sm:inline"> {site.phone.display}</span>
            <span className="sm:hidden"> Us</span>
          </a>
        </div>
      </div>
    </header>
  );
}

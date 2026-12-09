import Image from "next/image";
import Link from "next/link";
import { navLinks, season, site } from "@/data/site";

export default function SiteHeader() {
  return (
    <header>
      {season.closed && (
        <p className="bg-navy px-4 py-2 text-center text-cream">
          {season.closedBanner}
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

import Image from "next/image";
import Link from "next/link";
import SiteNav from "./SiteNav";
import { site } from "@/data/site";
import { getSiteStatus } from "@/server/site-status";

export default async function SiteHeader() {
  const status = await getSiteStatus();
  return (
    <header>
      {status.practice && (
        <p className="bg-amber-400 px-4 py-1 text-center text-sm text-balance font-bold text-charcoal">
          Practice site · No real orders or charges
        </p>
      )}
      {status.season.closed && status.season.banner && (
        <p className="bg-navy px-4 py-2 text-center text-balance wrap-anywhere text-cream">
          {status.season.banner}
        </p>
      )}
      <div className="bg-charcoal text-white">
        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-1 px-2 py-2 min-[360px]:px-3 sm:gap-3 sm:px-6 sm:py-3">
          <Link href="/" aria-label={`${site.name} home`}>
            <Image
              src="/brand/logo-white.svg"
              alt={site.name}
              width={150}
              height={76}
              preload
              className="h-auto w-[72px] min-[360px]:w-24 sm:w-[136px]"
            />
          </Link>
          <SiteNav accounts={status.onlineOrdering} />
          <div className="ml-auto flex items-center gap-2 text-sm whitespace-nowrap min-[360px]:text-base sm:gap-3 sm:text-lg lg:ml-0">
            {status.onlineOrdering && (
              <Link href="/order" className="rounded-md bg-white inline-flex min-h-11 items-center px-2 py-2 min-[360px]:px-3 font-bold text-navy hover:bg-sand sm:px-5">
                Order Online
              </Link>
            )}
            <a
              href={site.phone.href}
              className={
                status.onlineOrdering
                  ? "rounded-md border border-white/70 inline-flex min-h-11 items-center px-2 py-2 min-[360px]:px-3 text-white hover:bg-white/10 sm:px-4"
                  : "inline-flex min-h-11 items-center rounded-md bg-white px-4 py-2.5 text-charcoal hover:bg-sand"
              }
            >
              Call<span className="ml-1 hidden sm:max-lg:inline xl:inline"> {site.phone.display}</span>
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}

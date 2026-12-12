import Link from "next/link";
import { site } from "@/data/site";

export default function SiteFooter() {
  return (
    <footer className="bg-charcoal px-4 pt-8 pb-5 text-center text-sand underline-offset-4 sm:px-6 sm:pt-10 sm:pb-7">
      <p className="font-heading text-xl text-balance text-white">{site.name}</p>
      <p className="mt-2 text-balance">
        <a href={site.address.mapUrl} className="hover:underline">
          {site.address.street}, {site.address.cityStateZip}
        </a>
        <span className="hidden sm:inline"> · </span>
        <a href={site.phone.href} className="block py-2 whitespace-nowrap hover:underline sm:inline sm:py-0">
          {site.phone.display}
        </a>
      </p>
      <p className="mt-2 text-sm">A Mack family tradition since 1953.</p>
      <p className="mt-3 flex flex-wrap justify-center gap-x-2 text-base sm:gap-x-4">
        <Link href="/terms" className="inline-flex min-h-11 items-center px-2 hover:underline">
          Ordering terms
        </Link>
        <Link href="/privacy" className="inline-flex min-h-11 items-center px-2 hover:underline">
          Privacy
        </Link>
        <Link href="/staff" className="inline-flex min-h-11 items-center px-2 hover:underline">
          Staff
        </Link>
      </p>
    </footer>
  );
}

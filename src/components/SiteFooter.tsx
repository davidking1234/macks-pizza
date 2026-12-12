import Link from "next/link";
import { site } from "@/data/site";

export default function SiteFooter() {
  return (
    <footer className="bg-charcoal px-6 py-10 text-center text-sand">
      <p className="font-heading text-xl text-balance text-white">{site.name}</p>
      <p className="mt-2 text-balance">
        <a href={site.address.mapUrl} className="hover:underline">
          {site.address.street}, {site.address.cityStateZip}
        </a>
        <span className="hidden sm:inline"> · </span>
        <a href={site.phone.href} className="block whitespace-nowrap hover:underline sm:inline">
          {site.phone.display}
        </a>
      </p>
      <p className="mt-2 text-sm">A Mack family tradition since 1953.</p>
      <p className="mt-4 text-sm">
        <Link href="/terms" className="hover:underline">
          Ordering terms
        </Link>
        {" · "}
        <Link href="/privacy" className="hover:underline">
          Privacy
        </Link>
        {" · "}
        <Link href="/staff" className="hover:underline">
          Staff
        </Link>
      </p>
    </footer>
  );
}

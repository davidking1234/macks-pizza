import { site } from "@/data/site";

export default function SiteFooter() {
  return (
    <footer className="bg-charcoal px-6 py-10 text-center text-sand">
      <p className="font-heading text-xl text-white">{site.name}</p>
      <p className="mt-2">
        <a href={site.address.mapUrl} className="hover:underline">
          {site.address.street}, {site.address.cityStateZip}
        </a>
        {" · "}
        <a href={site.phone.href} className="hover:underline">
          {site.phone.display}
        </a>
      </p>
      <p className="mt-2 text-sm">A Mack family tradition since 1953.</p>
    </footer>
  );
}

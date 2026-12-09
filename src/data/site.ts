/**
 * Restaurant details shown across the site. Opening hours and the season
 * are settings staff change in the admin screens (see `src/lib/settings.ts`).
 */

export const site = {
  name: "Mack's Pizza of Stone Harbor",
  tagline:
    "Savor genuine, hand-tossed pizzas in a welcoming, family-oriented atmosphere just a short walk from the beach.",
  phone: { display: "(609) 368-6224", href: "tel:+16093686224" },
  address: {
    street: "8301 3rd Avenue",
    cityStateZip: "Stone Harbor, NJ 08247",
    note: "At the corner of 83rd and 3rd Ave.",
    mapUrl:
      "https://www.google.com/maps/search/?api=1&query=8301+3rd+Ave+Stone+Harbor+NJ+08247",
    mapEmbedUrl:
      "https://www.google.com/maps?q=8301+3rd+Ave,+Stone+Harbor,+NJ+08247&z=15&output=embed",
  },
};

export const navLinks = [
  { href: "/", label: "Home" },
  { href: "/menu", label: "Our Menu" },
  { href: "/home-bake-pies", label: "Home Bake Pies" },
  { href: "/gallery", label: "Gallery" },
];

/**
 * Restaurant details and season settings shown across the site.
 * Change the season here when the restaurant opens or closes for the year.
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

export const season = {
  /** True while the restaurant is shut for the winter. */
  closed: true,
  closedBanner: "Closed for the season. See you in Spring 2027!",
  closedHeadline: "The 2027 season begins Friday, April 30th.",
  closedNote: "Thank you for a great season!",
};

export interface DayHours {
  day: string;
  hours: string;
}

/** Hours shown while open. Edit as the schedule changes through the season. */
export const hours: DayHours[] = [
  { day: "Friday", hours: "4:00pm – 8:00pm" },
  { day: "Saturday", hours: "11:30am – 8:00pm" },
  { day: "Sunday", hours: "11:30am – 8:00pm" },
];

export const navLinks = [
  { href: "/", label: "Home" },
  { href: "/menu", label: "Our Menu" },
  { href: "/home-bake-pies", label: "Home Bake Pies" },
];

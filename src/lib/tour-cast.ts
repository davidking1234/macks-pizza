/**
 * The made-up customers the practice site's tour follows: one who phones and
 * one who orders online.
 *
 * Everyone trying the practice site shares one evening, so each tour under
 * way takes its own pair. Two people can then take the tour at the same time
 * without working on each other's orders. None of these surnames is one the
 * practice night makes up for its own customers.
 */
export interface Cast {
  /** The surname on the phone order. */
  phone: string;
  /** The full name on the online order. */
  online: string;
}

export const casts: Cast[] = [
  { phone: "Rivera", online: "Dana Whitman" },
  { phone: "Okafor", online: "Sam Ortega" },
  { phone: "Delgado", online: "Priya Shah" },
  { phone: "Kowalski", online: "Leo Fontaine" },
  { phone: "Brennan", online: "Maya Brooks" },
  { phone: "Castillo", online: "Nick Russo" },
  { phone: "Flanagan", online: "Tara Maddox" },
  { phone: "Petrov", online: "Owen Hartley" },
  { phone: "Lombardi", online: "Gina Vance" },
  { phone: "Whitaker", online: "Cole Avery" },
];

export function isCastOnlineName(name: unknown): name is string {
  return casts.some((cast) => cast.online === name);
}

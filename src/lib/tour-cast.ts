/**
 * The made-up customers the practice site's tour follows: one who phones, one
 * who orders online, and the name on the order the tour places for a person
 * who would rather not place the last chapter's order themselves.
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
  /** The full name on the online order the tour places in the person's place. */
  guest: string;
}

export const casts: Cast[] = [
  { phone: "Rivera", online: "Dana Whitman", guest: "Jo Mercer" },
  { phone: "Okafor", online: "Sam Ortega", guest: "Ben Aldana" },
  { phone: "Delgado", online: "Priya Shah", guest: "Ruth Calloway" },
  { phone: "Kowalski", online: "Leo Fontaine", guest: "Theo Lindgren" },
  { phone: "Brennan", online: "Maya Brooks", guest: "Nora Baptiste" },
  { phone: "Castillo", online: "Nick Russo", guest: "Eli Navarro" },
  { phone: "Flanagan", online: "Tara Maddox", guest: "Kate Harmon" },
  { phone: "Petrov", online: "Owen Hartley", guest: "Luis Varga" },
  { phone: "Lombardi", online: "Gina Vance", guest: "Amy Sorensen" },
  { phone: "Whitaker", online: "Cole Avery", guest: "Will Okada" },
];

export function isCastOnlineName(name: unknown): name is string {
  return casts.some((cast) => cast.online === name || cast.guest === name);
}

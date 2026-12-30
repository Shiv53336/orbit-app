/**
 * The facts behind the first-run welcome (components/login/IntroJourney.tsx), kept apart from
 * its drawing so they can be tested: who the person travels with, and which place comes first.
 * The painted world itself is in lib/littleWorld.ts.
 */

/** "Who do you usually travel with?" `as` finishes "Made for trips with …". */
export const WHO = [
  { id: "friends", label: "Friends", as: "friends" },
  { id: "family", label: "Family", as: "family" },
  { id: "partner", label: "My partner", as: "your partner" },
  { id: "work", label: "Work team", as: "your team" },
  // A tour organiser or travel agency: sign-in is followed by the agency set-up (lib/agency.ts, setAgencyIntent)
  { id: "clients", label: "I organise trips for clients", as: "your clients", agency: true },
] as const;

export type WhoId = (typeof WHO)[number]["id"];

/** Does this answer mean the person runs trips for clients, so the agency set-up should follow sign-in? */
export function leadsToAgency(id: string | null): boolean {
  return WHO.some((w) => w.id === id && "agency" in w && w.agency);
}

/** The places on the little world that it can open on */
export type HomePlace = "palace" | "tower" | "pyramids" | "pagoda";

const MIDDLE_EAST = /^Asia\/(Riyadh|Dubai|Qatar|Kuwait|Bahrain|Muscat|Aden|Baghdad|Amman|Beirut|Damascus|Jerusalem|Gaza|Hebron|Tehran)$/;
const EAST_ASIA = /^Asia\/(Shanghai|Urumqi|Hong_Kong|Macau|Taipei|Tokyo|Seoul|Pyongyang|Ulaanbaatar|Singapore|Kuala_Lumpur|Kuching|Bangkok|Jakarta|Pontianak|Makassar|Jayapura|Manila|Ho_Chi_Minh|Saigon|Phnom_Penh|Vientiane|Brunei|Yangon|Rangoon)$/;

/**
 * The place the welcome's little world opens on: one from the person's own part of the world where it
 * has one, read from the browser's time zone (the same signal the UPI line uses). Europe opens on the
 * iron tower, Africa and the Middle East on the Pyramids, East and South-East Asia on the pagoda.
 * Everywhere else, and when the zone is unknown, it is the palace.
 */
export function homePlace(timeZone: string | null | undefined): HomePlace {
  const tz = timeZone ?? "";
  if (/^Europe\//.test(tz)) return "tower";
  if (/^Africa\//.test(tz) || MIDDLE_EAST.test(tz)) return "pyramids";
  if (EAST_ASIA.test(tz)) return "pagoda";
  return "palace";
}

/**
 * From this width the welcome is laid out for a laptop: the world turns on the right and the words and questions
 * stand beside it on the left, where a phone has them in a panel along the bottom. The same width is in app/globals.css.
 */
export const WIDE_WELCOME = "(min-width: 1024px)";

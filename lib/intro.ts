/**
 * The facts behind the first-run welcome (components/login/IntroJourney.tsx), kept apart from
 * its drawing so they can be tested: which place comes first, and where the laptop layout starts.
 * The painted world itself is in lib/littleWorld.ts.
 */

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
 * From this width the welcome is laid out for a laptop: the world turns on the right and the words stand
 * beside it on the left, where a phone has them above and below it. The same width is in app/globals.css.
 */
export const WIDE_WELCOME = "(min-width: 1024px)";

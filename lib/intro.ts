/**
 * The facts behind the first-run welcome (components/login/IntroJourney.tsx), kept apart from
 * its drawing so they can be tested: who the person travels with, which landmark comes first,
 * and where the opening mark sits above the welcome panel.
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

export type LandmarkId = "taj-mahal" | "eiffel" | "pyramids" | "great-wall";

/** The four stops of the journey, in their usual order. `h` is the drawing's height in px. */
export const LANDMARKS: { id: LandmarkId; h: number; name: string; place: string }[] = [
  { id: "taj-mahal", h: 128, name: "Taj Mahal", place: "Agra · India" },
  { id: "eiffel", h: 160, name: "Eiffel Tower", place: "Paris · France" },
  { id: "pyramids", h: 60, name: "Pyramids", place: "Giza · Egypt" },
  { id: "great-wall", h: 130, name: "Great Wall", place: "Beijing · China" },
];

const MIDDLE_EAST = /^Asia\/(Riyadh|Dubai|Qatar|Kuwait|Bahrain|Muscat|Aden|Baghdad|Amman|Beirut|Damascus|Jerusalem|Gaza|Hebron|Tehran)$/;
const EAST_ASIA = /^Asia\/(Shanghai|Urumqi|Hong_Kong|Macau|Taipei|Tokyo|Seoul|Pyongyang|Ulaanbaatar|Singapore|Kuala_Lumpur|Kuching|Bangkok|Jakarta|Pontianak|Makassar|Jayapura|Manila|Ho_Chi_Minh|Saigon|Phnom_Penh|Vientiane|Brunei|Yangon|Rangoon)$/;

/**
 * The landmark the welcome opens on: one from the person's own part of the world where the journey
 * has one, read from the browser's time zone (the same signal the UPI line uses). Europe opens on the
 * Eiffel Tower, Africa and the Middle East on the Pyramids, East and South-East Asia on the Great Wall.
 * Everywhere else, and when the zone is unknown, it is the Taj Mahal as before.
 */
export function homeLandmark(timeZone: string | null | undefined): LandmarkId {
  const tz = timeZone ?? "";
  if (/^Europe\//.test(tz)) return "eiffel";
  if (/^Africa\//.test(tz) || MIDDLE_EAST.test(tz)) return "pyramids";
  if (EAST_ASIA.test(tz)) return "great-wall";
  return "taj-mahal";
}

/** The journey's landmarks with `first` moved to the front; the others keep their order. */
export function landmarkOrder(first: LandmarkId) {
  return [...LANDMARKS.filter((l) => l.id === first), ...LANDMARKS.filter((l) => l.id !== first)];
}

/**
 * The welcome panel (with the main button) is up from the first moment, so the opening mark and its
 * "Hello! I'm Orbit" play in the space above it instead of the middle of the screen.
 *   y0     top of the mark while it draws        y1  top of the mark once the two lines are under it
 *   scale  below 1 on a short screen, so the lines are never hidden behind the panel
 *   mid    the middle of the free space (the glow behind the mark)
 * `screenH` and `panelH` in px. The mark is 120 px tall; mark plus lines 234 px.
 */
export function openingLayout(screenH: number, panelH: number): { y0: number; y1: number; scale: number; mid: number } {
  const MARK = 120;
  const HELLO = 234;
  const TOP = 56; // under the Skip row
  const free = Math.max(0, screenH - panelH);
  const room = free - TOP - 12;
  const scale = Math.max(0.5, Math.min(1, room / HELLO));
  return {
    y0: Math.max(TOP, (free - MARK * scale) / 2),
    y1: Math.max(TOP, (free - HELLO * scale) / 2),
    scale,
    mid: free / 2,
  };
}

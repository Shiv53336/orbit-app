import { readJSON, writeJSON } from "./storage";
import type { TabKey, UserId } from "./types";

/**
 * Tips on a person's first trip (components/trip/Tips.tsx): a friend points at one real button at a time, and tapping it
 * is how you go on. Which tips there are, in what order, and who has had them. To take the tips out again: this file and
 * its test, components/trip/Tips.tsx, tips.css, public/art/tip-*.webp, <Tips> in TripScreen and the data-tip marks.
 */

/** Two sets, each seen once: a trip with friends, and an agency's first trip for clients */
export type TipSet = "trip" | "agency";

export interface Tip {
  id: string;
  say: string;
  /** The tab it is on: while another one is open, that tab is lit first. Missing: it is in the bar, on every tab */
  tab?: TabKey;
  /** What is lit, the first of these that can be seen */
  at: string[];
}

/** What the tips need to know about the trip */
export interface TipTrip {
  set: TipSet;
  canEdit: boolean;
  /** Something is planned already */
  planned: boolean;
  /** Somebody else has joined */
  joined: boolean;
}

const DAY = `[data-day]:not([data-state="done"]) .pl-dh`;

export function tipsFor(t: TipTrip): Tip[] {
  const all: (Tip | false)[] =
    t.set === "agency"
      ? [
          !t.planned && { id: "plan", say: "Drop in the PDF you already send.", tab: "itinerary", at: ['[data-tip="import"]'] },
          !t.joined && { id: "link", say: "One link brings all your travellers in.", tab: "manage", at: ['[data-tip="invite"]'] },
          { id: "tell", say: "Bus late? Tell everyone at once.", tab: "manage", at: ['[data-tip="update"]'] },
          { id: "paid", say: "And see who has paid.", tab: "manage", at: ['[data-tip="pay"]'] },
        ]
      : [
          t.planned && { id: "day", say: "Tap a day to see its stops.", tab: "itinerary", at: [DAY] },
          t.canEdit && (t.planned ? { id: "add", say: "Something missing? Add it here.", tab: "itinerary", at: ['[data-tip="add"]', ".pp-add"] } : { id: "add", say: "Start here. Add your first stop.", tab: "itinerary", at: [DAY, ".pp-add"] }),
          t.canEdit && !t.joined && { id: "ask", say: "Bring everyone in. They see the same plan.", tab: "itinerary", at: ['[data-tip="invite"]'] },
          { id: "split", say: "Paid for lunch? Orbit splits it.", at: ['[data-tab="expenses"]'] },
        ];
  return all.filter((x) => !!x);
}

export const LAST_WORDS: Record<TipSet, string> = { trip: "You’re ready to go!", agency: "Ready for your next group!" };

const KEY = "orbit.v1.tips";
/** What this phone knows: "seen", or the tips already tapped, to go on from there */
type Known = Record<UserId, Partial<Record<TipSet, "seen" | string[]>>>;

const known = (uid: UserId, set: TipSet) => readJSON<Known>(KEY, {})[uid]?.[set];
function note(uid: UserId, set: TipSet, value: "seen" | string[]) {
  const all = readJSON<Known>(KEY, {});
  writeJSON(KEY, { ...all, [uid]: { ...all[uid], [set]: value } });
}

export const tipsSeen = (uid: UserId, set: TipSet): boolean => known(uid, set) === "seen";
export const endTips = (uid: UserId, set: TipSet) => note(uid, set, "seen");
/** The tips tapped so far, on an earlier visit */
export const tipsDone = (uid: UserId, set: TipSet): string[] => {
  const was = known(uid, set);
  return Array.isArray(was) ? was : [];
};
export const tipDone = (uid: UserId, set: TipSet, id: string) => {
  if (!tipsSeen(uid, set)) note(uid, set, [...new Set([...tipsDone(uid, set), id])]);
};

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the friend stands: under what is lit, or over it (from the foot of the screen up, as words grow) when there is no room below */
export function friendAt(lit: Box, screen: number, friend: number): { top: number } | { bottom: number } {
  const gap = 18;
  const under = lit.top + lit.height + gap;
  return under + friend <= screen - 8 ? { top: under } : { bottom: screen - lit.top + gap };
}

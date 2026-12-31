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

/** A day that is folded, with stops in it: the one that is open already shows them */
const DAY = `[data-closed]:not([data-state="done"]) .pl-dh`;

/** The gold button on the ticket of an empty plan: the sights near it, or without a place the import (plan/PlanTicket.tsx) */
const GOLD = ['[data-tip="start"]', '[data-tip="import"]', ".pp-add"];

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
          t.canEdit && (t.planned ? { id: "add", say: "Something missing? Add it here.", tab: "itinerary", at: ['[data-tip="add"]', ".pp-add"] } : { id: "add", say: "Start here.", tab: "itinerary", at: GOLD }),
          t.canEdit && !t.joined && { id: "ask", say: "Bring everyone in. They see the same plan.", tab: "itinerary", at: ['[data-tip="invite"]'] },
          { id: "split", say: "Paid for lunch? Orbit splits it.", at: ['[data-tab="expenses"]'] },
        ];
  return all.filter((x) => !!x);
}

/** What the friend says at the end. A tip is done once its button was tapped, so the plan can still be empty: then nobody is ready */
export function lastWords({ set, canEdit, planned }: Pick<TipTrip, "set" | "canEdit" | "planned">): string {
  if (!planned) return !canEdit ? "The plan is on its way." : set === "agency" ? "Add a plan when you’re ready." : "Add a stop when you’re ready.";
  return set === "agency" ? "Ready for your next group!" : "You’re ready to go!";
}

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

/** A stretch of the screen, from the top down */
export interface Room {
  top: number;
  bottom: number;
}

/** Between the light and the friend, and between either and the edge of its room */
const GAP = 18;
const EDGE = 8;
/** Less than this of a thing is not worth a light: a finger's height, and the light round it */
const LEAST = 56;

/** Nothing lies over it. A thing taller than its room is as clear as it gets with its top in view */
export const isClear = (lit: Box, page: Room): boolean => lit.top >= page.top - 1 && (lit.top + lit.height <= page.bottom + 1 || (lit.height > page.bottom - page.top && lit.top <= page.top + EDGE));

const under = (lit: Box) => lit.top + lit.height + GAP;
const over = (lit: Box, friend: number) => lit.top - GAP - friend;
const fits = (lit: Box, room: Room, friend: number) => under(lit) + friend <= room.bottom - EDGE || over(lit, friend) >= room.top;

/**
 * How far to scroll until a thing is clear of the bars (`page`) with room for the friend (`room`): to the middle, higher
 * when the friend would not fit under it there, and on a low screen down to the foot, so that the friend stands over it.
 * Where even that is too little for both, all of the friend comes first, and the thing starts under it.
 */
export function scrollFor(lit: Box, page: Room, room: Room, friend: number): number {
  if (isClear(lit, page) && fits(lit, room, friend)) return 0;
  const lowest = page.bottom - EDGE - lit.height;
  const high = Math.min((page.top + page.bottom - lit.height) / 2, lowest - GAP - friend);
  return Math.round(lit.top - (high >= page.top + EDGE ? high : Math.max(page.top, lowest, room.top + friend + EDGE)));
}

/** Where the friend's top is: under what is lit, else over it, else as far from it as the screen allows. All of the friend stays on the screen */
export function friendAt(lit: Box, room: Room, friend: number): number {
  if (under(lit) + friend <= room.bottom - EDGE) return under(lit);
  if (over(lit, friend) >= room.top) return over(lit, friend);
  const above = lit.top - room.top >= room.bottom - lit.top - lit.height;
  return above ? room.top : Math.max(room.top, room.bottom - EDGE - friend);
}

/**
 * Where the friend stands and how much of the thing is lit, from its top down. The friend's last line is Skip, so nothing
 * lit is ever under the friend: when both don't fit, on a small phone with large text, the foot of the thing stays dark.
 * Null when a bar is over the thing, or too little of it would be lit. A tab or a button in the bar (no `page`) is small.
 */
export function placeFor(lit: Box, page: Room | null, room: Room, friend: number): { friend: number; height: number } | null {
  const at = friendAt(lit, room, friend);
  if (!page) return { friend: at, height: lit.height };
  const end = lit.top + lit.height;
  const cut = end > page.bottom + 1;
  const most = page.bottom - EDGE - Math.max(page.top, room.top + friend + EDGE);
  if (lit.top < page.top - 1 || (cut && lit.height <= most)) return null;
  const foot = cut ? page.bottom - EDGE : end;
  // A page stops within 2 px of where it was sent
  const over = { friend: room.top, height: lit.top >= room.top + friend + EDGE - 2 ? foot - lit.top : 0 };
  const low = room.bottom - EDGE - friend;
  const below = { friend: low, height: Math.min(foot, low - EDGE) - lit.top };
  const [first, other] = at === room.top ? [over, below] : [below, over];
  const best = fits(lit, room, friend) ? { friend: at, height: foot - lit.top } : other.height > first.height ? other : first;
  return best.height >= Math.min(lit.height, LEAST) ? best : null;
}

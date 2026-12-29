import { readJSON, writeJSON } from "./storage";

/**
 * An itinerary that waits to be read into a trip: the day's AI reads without a trip were used up, or there was no
 * internet, when the trip was made. The file or the text itself is in this phone's blob store under `blobKey`,
 * and this list says which trip each one belongs to, so it survives closing the app and never opens in another
 * trip. It stays on this phone: nothing here is sent anywhere, or shown to anyone else on the trip.
 *
 * Only the list is here. Reading one is components/agency/newtrip/waiting.ts.
 */
export interface WaitingPlan {
  tripId: string;
  /** Whose it is, on a phone two people share */
  uid: string;
  /** "Brochure.pdf", "Pasted itinerary" */
  name: string;
  kind: "pdf" | "image" | "text";
  blobKey: string;
  at: number;
  /** Why it couldn't be read the last time */
  problem?: string;
}

/** `reading`: Orbit is reading it now. Not kept: after the app is closed it is only waiting again. */
export type WaitingNow = WaitingPlan & { reading: boolean };

/** How a sentence speaks of it: "Brochure.pdf", "your pasted itinerary" */
export const planCalled = (p: Pick<WaitingPlan, "name" | "kind">): string => (p.kind === "text" && !/\.\w+$/.test(p.name) ? `your ${p.name[0].toLowerCase()}${p.name.slice(1)}` : p.name);
export const startOf = (words: string): string => words[0].toUpperCase() + words.slice(1);

const KEY = "orbit.v1.waitingPlans";
let cache: Record<string, WaitingNow> | null = null;
const subs = new Set<() => void>();

function all(): Record<string, WaitingNow> {
  if (typeof window === "undefined") return {};
  return (cache ??= Object.fromEntries(Object.entries(readJSON<Record<string, WaitingPlan>>(KEY, {})).map(([id, p]) => [id, { ...p, reading: false }])));
}

function save(next: Record<string, WaitingNow>) {
  cache = next;
  writeJSON(KEY, Object.fromEntries(Object.entries(next).map(([id, { reading: _now, ...p }]) => [id, p])));
  subs.forEach((f) => f());
}

export function waitingPlan(tripId: string, uid: string): WaitingNow | null {
  const p = all()[tripId];
  return p?.uid === uid ? p : null;
}

/** Signing out clears this phone's copy of everything: not while an itinerary is kept only here. */
export const hasWaitingPlans = (uid: string): boolean => Object.values(all()).some((p) => p.uid === uid);

export function setWaitingPlan(plan: WaitingPlan): void {
  save({ ...all(), [plan.tripId]: { ...plan, reading: false } });
}

export function patchWaitingPlan(tripId: string, patch: { reading?: boolean; problem?: string }): void {
  const p = all()[tripId];
  if (p) save({ ...all(), [tripId]: { ...p, ...patch } });
}

/** Takes it off the list; returns the file to delete, if there was one. */
export function forgetWaitingPlan(tripId: string): string[] {
  const { [tripId]: gone, ...rest } = all();
  if (!gone) return [];
  save(rest);
  return [gone.blobKey];
}

export function subscribeWaitingPlans(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

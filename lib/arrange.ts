import { haversineKm } from "./geo";
import { newId } from "./ids";
import type { Day, LatLng, Stop } from "./types";

/** Places picked for a trip, turned into stops on its days. No AI: the order comes from distances. */

export interface PickedPlace {
  title: string;
  at: LatLng;
}

/** "spread": a sensible plan over the trip's days · "day1": everything on Day 1 for the person to arrange */
export type ArrangeMode = "spread" | "day1";

/** Times given to a day's places, in order. A sixth place onwards follows an hour apart. */
const SLOTS = ["09:00", "11:00", "13:30", "15:30", "17:30"];

export function slotTime(i: number): string {
  if (i < SLOTS.length) return SLOTS[i];
  const h = Math.min(22, 19 + (i - SLOTS.length));
  return `${String(h).padStart(2, "0")}:00`;
}

/** Visits each place after its nearest unvisited neighbour, starting from the first one picked. */
export function nearestOrder<T extends PickedPlace>(places: T[]): T[] {
  if (places.length < 3) return [...places];
  const left = [...places];
  const out = [left.shift()!];
  while (left.length) {
    const from = out[out.length - 1].at;
    let best = 0;
    for (let i = 1; i < left.length; i++) if (haversineKm(from, left[i].at) < haversineKm(from, left[best].at)) best = i;
    out.push(left.splice(best, 1)[0]);
  }
  return out;
}

/**
 * Which day and time each place gets.
 * - spread: places near each other share a day, and the days fill evenly from Day 1
 *   (7 places over 3 days → 3, 2, 2). More places than fit comfortably still all get a day.
 * - day1: all on Day 1 in the order they were picked.
 */
export function arrangePlaces<T extends PickedPlace>(places: T[], dayCount: number, mode: ArrangeMode): { place: T; day: number; time: string }[] {
  const days = Math.max(1, dayCount);
  if (mode === "day1" || days === 1) return places.map((place, i) => ({ place, day: 1, time: slotTime(i) }));
  const ordered = nearestOrder(places);
  const used = Math.min(days, ordered.length);
  const out: { place: T; day: number; time: string }[] = [];
  let i = 0;
  for (let d = 0; d < used; d++) {
    const count = Math.floor(ordered.length / used) + (d < ordered.length % used ? 1 : 0);
    for (let k = 0; k < count; k++) out.push({ place: ordered[i++], day: d + 1, time: slotTime(k) });
  }
  return out;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The first time slot later than every stop already on a day, so added places follow what is there. */
function slotAfter(stops: Stop[]): number {
  const latest = stops.reduce((m, s) => (s.time && s.time > m ? s.time : m), "");
  if (!latest) return 0;
  for (let i = 0; i < 9; i++) if (slotTime(i) > latest) return i;
  return 9;
}

/**
 * The trip's days with the picked places added as stops. A place already on its day is left alone.
 * On a day that already has stops, the new ones get times after the last of them.
 * `range` keeps them within one place's days of a trip with several places (Day 3–4 of 5).
 */
export function addPlaces(days: Day[], places: PickedPlace[], mode: ArrangeMode, range?: { from: number; to: number }): { days: Day[]; added: number } {
  const next: Day[] = days.map((d) => ({ ...d, stops: [...d.stops] }));
  const from = Math.max(1, Math.min(next.length, range?.from ?? 1));
  const to = Math.max(from, Math.min(next.length, range?.to ?? next.length));
  const start = next.map((d) => slotAfter(d.stops));
  const count = next.map(() => 0);
  let added = 0;
  for (const { place, day } of arrangePlaces(places, to - from + 1, mode)) {
    const i = from + day - 2;
    const target = next[i];
    if (!target || target.stops.some((s) => same(s.place, place.title))) continue;
    const stop: Stop = { id: newId(), time: slotTime(start[i] + count[i]++), place: place.title, note: "", coords: place.at };
    target.stops.push(stop);
    added++;
  }
  return { days: next, added };
}

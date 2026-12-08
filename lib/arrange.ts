import { haversineKm } from "./geo";
import { newId } from "./ids";
import type { Day, LatLng, Stop } from "./types";

/** Places picked for a trip, turned into stops on its days. No AI: the order comes from distances. */

export interface PickedPlace {
  title: string;
  at: LatLng;
  /** The town it was picked under ("Tirupati"). Places of one town stay together on the plan. */
  group?: string;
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

/** `items` over `days` days as evenly as possible, the earlier days taking the extra (7 over 3 → 3, 2, 2). */
function split<T>(items: T[], days: number, firstDay: number): { place: T; day: number; time: string }[] {
  const out: { place: T; day: number; time: string }[] = [];
  let i = 0;
  for (let d = 0; d < days; d++) {
    const count = Math.floor(items.length / days) + (d < items.length % days ? 1 : 0);
    for (let k = 0; k < count; k++) out.push({ place: items[i++], day: firstDay + d, time: slotTime(k) });
  }
  return out;
}

/**
 * Which day and time each place gets.
 * - spread: places near each other share a day, and the days fill evenly from Day 1
 *   (7 places over 3 days → 3, 2, 2). Places picked under several towns keep each
 *   town on its own days, in the order the towns were picked; a town with more
 *   places gets more of the days. With fewer days than towns, towns share days.
 * - day1: all on Day 1 in the order they were picked.
 */
export function arrangePlaces<T extends PickedPlace>(places: T[], dayCount: number, mode: ArrangeMode): { place: T; day: number; time: string }[] {
  const days = Math.max(1, dayCount);
  if (mode === "day1" || days === 1) return places.map((place, i) => ({ place, day: 1, time: slotTime(i) }));
  const groups = new Map<string, T[]>();
  for (const p of places) groups.set(p.group ?? "", [...(groups.get(p.group ?? "") ?? []), p]);
  const towns = [...groups.values()].map(nearestOrder);
  if (towns.length < 2 || days < towns.length) {
    const ordered = towns.length < 2 ? (towns[0] ?? []) : towns.flat();
    return split(ordered, Math.min(days, ordered.length), 1);
  }
  // A day for every town, then the spare days go to the towns with the most to see per day
  const alloc = towns.map(() => 1);
  for (let spare = days - towns.length; spare > 0; spare--) {
    let best = -1;
    towns.forEach((t, i) => {
      if (t.length > alloc[i] && (best < 0 || t.length / alloc[i] > towns[best].length / alloc[best])) best = i;
    });
    if (best < 0) break;
    alloc[best]++;
  }
  const out: { place: T; day: number; time: string }[] = [];
  let day = 1;
  towns.forEach((t, i) => {
    out.push(...split(t, alloc[i], day));
    day += alloc[i];
  });
  return out;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The first time slot later than everything already on a day, so new stops follow the ones that are there. */
function slotAfter(stops: Stop[]): number {
  if (!stops.length) return 0;
  const latest = stops.reduce((m, s) => (s.time > m ? s.time : m), "");
  for (let i = 0; i < 9; i++) if (slotTime(i) > latest) return i;
  return 9;
}

/**
 * The trip's days with the picked places added as stops. A place already in the plan is left alone.
 * A plan that already has stops keeps them: "spread" uses the days with nothing on them when there
 * are any, and stops added to a day that has some come after the ones already there.
 */
export function addPlaces(days: Day[], places: PickedPlace[], mode: ArrangeMode): { days: Day[]; added: number } {
  const next: Day[] = days.map((d) => ({ ...d, stops: [...d.stops] }));
  const fresh = places.filter((p) => !next.some((d) => d.stops.some((s) => same(s.place, p.title))));
  const free = next.flatMap((d, i) => (d.stops.length ? [] : [i]));
  const onFree = mode === "spread" && free.length > 0 && free.length < next.length;
  const from = next.map((d) => slotAfter(d.stops));
  const count = next.map(() => 0);
  let added = 0;
  for (const { place, day } of arrangePlaces(fresh, onFree ? free.length : next.length, mode)) {
    const i = onFree ? free[day - 1] : day - 1;
    const target = next[i];
    if (!target) continue;
    const stop: Stop = { id: newId(), time: slotTime(from[i] + count[i]++), place: place.title, note: "", coords: place.at };
    target.stops.push(stop);
    added++;
  }
  return { days: next, added };
}

import { clock, toMin } from "./dayTimes";
import { gapsFor, type Gap } from "./freeTime";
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

/** A picked place starts no later than this while the day has room before it */
const EVENING = "19:00";

/**
 * A time for one more place on a day that is full to the evening: in one of its gaps, the one that adds the least way,
 * at one of the usual times when the gap has one. With no gap left, after everything else, each at a time of its own.
 */
function timeInDay(stops: Stop[], at: LatLng, nowMin: number | null): string {
  const gaps = gapsFor(stops, { coords: at }, { nowMin }).filter((g) => clock(g.from) <= EVENING);
  const usual = (g: Gap) => SLOTS.find((t) => toMin(t) >= g.from && toMin(t) <= g.to);
  const gap = gaps.sort((x, y) => Number(!usual(x)) - Number(!usual(y)) || x.addKm - y.addKm || x.from - y.from)[0];
  if (gap) return usual(gap) ?? clock(gap.after ? gap.from : gap.to);
  const taken = new Set(stops.map((s) => s.time));
  let t = Math.max(nowMin ?? 0, ...stops.map((s) => toMin(s.time))) + 60;
  t = Math.min(Math.ceil(t / 15) * 15, 23 * 60 + 45);
  while (t > 0 && taken.has(clock(t))) t -= 5;
  return clock(t);
}

export interface Added {
  days: Day[];
  added: number;
  /** The stops that are new, for Undo */
  ids: string[];
}

/**
 * The trip's days with the picked places added as stops. A place already on its day is left alone.
 * On a day that already has stops, the new ones follow the last of them, and once the evening is reached they go into
 * the day's free hours. `range` keeps them within one place's days of a trip with several places (Day 3–4 of 5).
 * `today`: that day (1 = the first) and its clock, so nothing is put at a time that has passed.
 */
export function addPlaces(days: Day[], places: PickedPlace[], mode: ArrangeMode, range?: { from: number; to: number }, today?: { day: number; nowMin: number } | null): Added {
  const next: Day[] = days.map((d) => ({ ...d, stops: [...d.stops] }));
  const from = Math.max(1, Math.min(next.length, range?.from ?? 1));
  const to = Math.max(from, Math.min(next.length, range?.to ?? next.length));
  const start = next.map((d) => slotAfter(d.stops));
  const count = next.map(() => 0);
  const ids: string[] = [];
  for (const { place, day } of arrangePlaces(places, to - from + 1, mode)) {
    const i = from + day - 2;
    const target = next[i];
    if (!target || target.stops.some((s) => same(s.place, place.title))) continue;
    const slot = slotTime(start[i] + count[i]);
    const nowMin = today?.day === i + 1 ? today.nowMin : null;
    // An empty day keeps the usual times, however many places it gets
    const follows = !days[i].stops.length || slot <= EVENING;
    const time = follows && (nowMin === null || toMin(slot) > nowMin) ? slot : timeInDay(target.stops, place.at, nowMin);
    if (time === slot) count[i]++;
    const stop: Stop = { id: newId(), time, place: place.title, note: "", coords: place.at };
    target.stops.push(stop);
    ids.push(stop.id);
  }
  return { days: next, added: ids.length, ids };
}

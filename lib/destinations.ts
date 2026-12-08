import type { Destination, LatLng, Trip } from "./types";

/** A place on the New trip form, before it has day numbers. */
export interface PlaceStay {
  id: string;
  name: string;
  coords?: LatLng | null;
  days: number;
}

/** "Day 3" or "Days 3–4" */
export function spanLabel(from: number, to: number): string {
  return from === to ? `Day ${from}` : `Days ${from}–${to}`;
}

/** The places in order with their stays, as day ranges: 2 + 1 + 2 days → Days 1–2, Day 3, Days 4–5. */
export function toDestinations(stays: PlaceStay[]): Destination[] {
  let from = 1;
  return stays.map((s) => {
    const d: Destination = { id: s.id, name: s.name, ...(s.coords ? { coords: s.coords } : {}), fromDay: from, toDay: from + s.days - 1 };
    from += s.days;
    return d;
  });
}

/**
 * Stays that add up to the trip's length, changing as little as possible:
 * spare days go to the last place, and missing ones come from the longest stays
 * (the later one on a tie). Every place keeps at least one day, so when there are
 * more places than days the total stays too high and the form says so.
 */
export function fitDays(days: number[], total: number): number[] {
  const out = days.map((d) => Math.max(1, Math.round(d)));
  if (!out.length) return out;
  let sum = out.reduce((a, b) => a + b, 0);
  if (sum < total) out[out.length - 1] += total - sum;
  while (sum > total) {
    let longest = -1;
    for (let i = out.length - 1; i >= 0; i--) if (out[i] > 1 && (longest < 0 || out[i] > out[longest])) longest = i;
    if (longest < 0) break;
    out[longest]--;
    sum--;
  }
  return out;
}

/**
 * `total` days shared as evenly as `n` places allow. Spare days go to the ends first (first,
 * last, second, second to last…), where arriving and leaving take time: 3 places over 5 days
 * is 2/1/2. More places than days gives each one day (the form flags it).
 */
export function evenDays(n: number, total: number): number[] {
  if (n <= 0) return [];
  const base = Math.max(1, Math.floor(total / n));
  const out = Array<number>(n).fill(base);
  let spare = Math.max(0, total - base * n);
  for (let k = 0; spare > 0; k++, spare--) out[k % 2 === 0 ? k / 2 : n - 1 - (k - 1) / 2]++;
  return out;
}

/** Whether the days are still the even split (nobody changed them by hand) */
export function isEvenSplit(days: number[], total: number): boolean {
  const even = evenDays(days.length, total);
  return days.every((d, i) => d === even[i]);
}

/** The place a day of the trip is in; days past the last range (the trip got longer) stay in the last place. */
export function destinationOf(trip: Pick<Trip, "destinations">, day: number): Destination | null {
  const list = trip.destinations ?? [];
  if (list.length < 2) return null;
  return list.find((d) => day >= d.fromDay && day <= d.toDay) ?? (day > list[list.length - 1].toDay ? list[list.length - 1] : null);
}

/** Its days within a trip of `dayCount` days, or null when the trip no longer reaches it */
export function destinationRange(d: Destination, dayCount: number, last: boolean): { from: number; to: number } | null {
  if (d.fromDay > dayCount) return null;
  return { from: d.fromDay, to: last ? dayCount : Math.min(d.toDay, dayCount) };
}

import type { Day, LatLng } from "./types";

/**
 * The clock where the trip is. "Today", the live day, the stop that is on now and how late the group is were
 * all read off the viewer's own phone: family at home, or an agency's desk in another country, saw the wrong
 * day and the wrong stop for hours. The time zone is taken from where the trip is that day (its pinned
 * stops), so nothing has to be set by anyone and a trip through several zones follows them.
 *
 * This file has no dependencies: the place-to-zone table (tz-lookup, about 70 KB) is loaded by the app when
 * it starts (lib/zones.ts) and handed over with setZoneLookup. Until then, on the server, and for a trip
 * with no pinned stop, the clock is the device's own, as it always was.
 */
type ZoneAt = (c: LatLng) => string | null;

let zoneAt: ZoneAt | null = null;
const waiting = new Set<() => void>();

export function setZoneLookup(fn: ZoneAt | null): void {
  zoneAt = fn;
  waiting.forEach((l) => l());
}

/** Is the table here? What was worked out before it came is worked out again */
export const zonesReady = (): boolean => zoneAt !== null;

/** Told when the table of zones has arrived, so a screen can draw again with the trip's own clock. */
export function onZonesReady(cb: () => void): () => void {
  waiting.add(cb);
  return () => void waiting.delete(cb);
}

/** The wall clock in a time zone, as a Date whose own fields (getHours, getDate…) read that clock. */
export function clockIn(zone: string | null | undefined, now: Date): Date {
  if (!zone) return now;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(now);
    const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const there = new Date(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
    return Number.isNaN(there.getTime()) ? now : there;
  } catch {
    return now; // a zone this phone doesn't know
  }
}

/** Where the group is on a day: that day's first pinned stop, else the last one before it, else the first after. */
export function anchorOf(days: Pick<Day, "stops">[], dayIdx: number): LatLng | null {
  const pins = (d: Pick<Day, "stops"> | undefined) => (d?.stops ?? []).filter((s) => s.coords).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  const at = Math.max(0, Math.min(days.length - 1, dayIdx));
  const today = pins(days[at])[0];
  if (today) return today.coords!;
  for (let i = at - 1; i >= 0; i--) {
    const p = pins(days[i]);
    if (p.length) return p[p.length - 1].coords!;
  }
  for (let i = at + 1; i < days.length; i++) {
    const p = pins(days[i]);
    if (p.length) return p[0].coords!;
  }
  return null;
}

/** Every pinned place of a day (0-based); without any, the one the trip is nearest to then (anchorOf). */
export function pinsOfDay(days: Pick<Day, "stops">[] | undefined, dayIdx: number): LatLng[] {
  if (!days?.length) return [];
  const own = (days[dayIdx]?.stops ?? []).flatMap((s) => (s.coords ? [s.coords] : []));
  const near = own.length ? null : anchorOf(days, dayIdx);
  return near ? [near] : own;
}

/** The time zone of a place, then any other within `km` of it on land. Empty while the table is not there. */
export function zonesAround(c: LatLng, km: number): string[] {
  const at = (lat: number, lng: number) => {
    try {
      return zoneAt?.({ lat, lng }) ?? null;
    } catch {
      return null;
    }
  };
  const own = at(c.lat, c.lng);
  if (!own) return [];
  const out = new Set([own]);
  for (const r of [km / 3, (2 * km) / 3, km])
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      const zone = at(c.lat + (r / 111.2) * Math.cos(a), c.lng + (r / (111.3 * Math.max(0.1, Math.cos((c.lat * Math.PI) / 180)))) * Math.sin(a));
      // The open sea has zones of its own ("Etc/GMT-5")
      if (zone && !zone.startsWith("Etc/")) out.add(zone);
    }
  return [...out];
}

/** The time zone the trip is in on a day (0-based), or null when it can't be told. */
export function zoneOfDay(days: Pick<Day, "stops">[] | undefined, dayIdx: number): string | null {
  if (!zoneAt || !days?.length) return null;
  const at = anchorOf(days, dayIdx);
  try {
    return at ? zoneAt(at) : null;
  } catch {
    return null;
  }
}

const dayNumber = (startDate: string, clock: Date): number => {
  const [y, m, d] = startDate.split("-").map(Number);
  return Math.round((Date.UTC(clock.getFullYear(), clock.getMonth(), clock.getDate()) - Date.UTC(y, m - 1, d)) / 86_400_000);
};

/**
 * `now` as the clock reads where the trip is. Which day it is there is worked out from the zone the trip
 * starts in; the time of day then comes from the zone of that day.
 */
export function tripClock(trip: { startDate: string; days?: Pick<Day, "stops">[] }, now: Date): Date {
  if (!zoneAt || !trip.days?.length) return now;
  const start = zoneOfDay(trip.days, 0);
  if (!start) return now;
  const first = clockIn(start, now);
  const zone = zoneOfDay(trip.days, dayNumber(trip.startDate, first)) ?? start;
  return zone === start ? first : clockIn(zone, now);
}

/** Minutes since midnight where the trip is. */
export function tripMinutes(trip: { startDate: string; days?: Pick<Day, "stops">[] }, now: Date): number {
  const c = tripClock(trip, now);
  return c.getHours() * 60 + c.getMinutes();
}

/** How far the trip's clock is ahead of this device's at a moment, in ms (to the minute). 0 in the same zone. */
export function tripOffsetMs(trip: { startDate: string; days?: Pick<Day, "stops">[] }, at: Date): number {
  return Math.round((tripClock(trip, at).getTime() - at.getTime()) / 60_000) * 60_000;
}

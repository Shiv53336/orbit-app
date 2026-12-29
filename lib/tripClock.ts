import { haversineKm } from "./haversine";
import { isAirport, isStation } from "./travel";
import type { Day, LatLng, Stop } from "./types";

/**
 * The clock where the trip is. "Today", the live day, the stop that is on now and how late the group is were
 * all read off the viewer's own phone: family at home, or an agency's desk in another country, saw the wrong
 * day and the wrong stop for hours. The time zone is taken from where the trip is that day (its pinned
 * stops), so nothing has to be set by anyone and a trip through several zones follows them.
 *
 * This file needs no screen and no network: the place-to-zone table (tz-lookup, about 70 KB) is loaded by the app when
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

const minutesIn = (hhmm: string): number => {
  const [h, m] = (hhmm ?? "").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** How many minutes a zone's clock is ahead of UTC at a moment. Kept by the hour: a day's stops ask for it again and again. */
const aheads = new Map<string, number>();
function aheadOf(zone: string, at: number): number {
  const hour = Math.floor(at / 3_600_000);
  const key = `${zone}|${hour}`;
  let n = aheads.get(key);
  if (n === undefined) {
    const d = new Date(hour * 3_600_000);
    const c = clockIn(zone, d);
    n = Math.round((Date.UTC(c.getFullYear(), c.getMonth(), c.getDate(), c.getHours(), c.getMinutes()) - d.getTime()) / 60_000);
    if (aheads.size > 500) aheads.clear();
    aheads.set(key, n);
  }
  return n;
}
const zoneFor = (c: LatLng): string | null => {
  try {
    return zoneAt?.(c) ?? null;
  } catch {
    return null;
  }
};

/** Between two clocks nobody goes faster than this: by road, and with an airport or a station on the day */
const BY_ROAD_KMH = 140;
const BY_AIR_KMH = 1100;

type Placed = Pick<Stop, "time" | "place"> & Partial<Pick<Stop, "placeEn" | "coords" | "leg">>;

/**
 * For a day that goes through more than one time zone: how far ahead of UTC the clock is at each stop, in minutes. A
 * flight that leaves Tokyo at 5:00 PM and lands in Los Angeles at 9:55 AM the same day lands after it left, and only
 * this tells. Null for a day in one zone, which is nearly every day, and when the way between the zones can't be made in
 * the time (a pin in the wrong country moves no stop).
 */
export function dayClocks<T extends Placed>(stops: T[], at: number = Date.now()): Map<T, number> | null {
  if (!zoneAt) return null;
  const pinned = stops.filter((s) => s.coords);
  if (pinned.length < 2) return null;
  const lngs = pinned.map((s) => s.coords!.lng);
  if (Math.max(...lngs) - Math.min(...lngs) < 1) return null;
  const out = new Map<T, number>();
  for (const s of pinned) {
    const zone = zoneFor(s.coords!);
    if (!zone) return null;
    out.set(s, aheadOf(zone, at));
  }
  if (new Set(out.values()).size < 2) return null;
  const utc = (s: T, ahead = out.get(s)!) => minutesIn(s.time) - ahead;
  const order = [...pinned].sort((a, b) => utc(a) - utc(b));
  const rides = stops.some((s) => s.leg || isAirport(s) || isStation(s));
  /** The stretches of the day with one clock, in the order they come */
  const parts: { ahead: number; from: number; to: number }[] = [];
  for (const [i, s] of order.entries()) {
    const ahead = out.get(s)!;
    const last = parts[parts.length - 1];
    if (last?.ahead === ahead) {
      last.to = utc(s);
      continue;
    }
    if (last) {
      const hours = (utc(s) - utc(order[i - 1])) / 60;
      if (hours <= 0 || haversineKm(order[i - 1].coords!, s.coords!) / hours > (rides ? BY_AIR_KMH : BY_ROAD_KMH)) return null;
    }
    parts.push({ ahead, from: utc(s), to: utc(s) });
  }
  // A stop with no pin is in the stretch its time fits: before the flight left, or after it landed
  for (const s of stops) {
    if (out.has(s)) continue;
    const off = parts.map((p, k) => Math.max(0, k ? p.from - utc(s, p.ahead) : 0, k < parts.length - 1 ? utc(s, p.ahead) - p.to : 0));
    out.set(s, parts[off.indexOf(Math.min(...off))].ahead);
  }
  return out;
}

/** Minutes of the day by one clock for all of its stops, so that they can be compared and put in order */
export function minutesOfDay<T extends Placed>(stops: T[], at?: number): (s: T) => number {
  const clocks = dayClocks(stops, at);
  return clocks ? (s) => minutesIn(s.time) - (clocks.get(s) ?? 0) : (s) => minutesIn(s.time);
}

/**
 * The last of a day's stops (in order) whose time has come, -1 for none. `nowMin` is the clock where the group is
 * (tripMinutes): on a day with a flight that is one of two clocks, and the real time says which.
 */
export function comeIndex<T extends Placed>(stops: T[], nowMin: number, now: number = Date.now()): number {
  return lastBy(stops, untilOf(stops, nowMin, now));
}
const lastBy = <T,>(stops: T[], until: (s: T) => number): number => stops.reduce((at, s, i) => (until(s) <= 0 ? i : at), -1);

/** How many minutes there are to a stop of the day; below 0 when its time has come */
export function untilOf<T extends Placed>(stops: T[], nowMin: number, now: number = Date.now()): (s: T) => number {
  const clocks = dayClocks(stops, now);
  if (!clocks) return (s) => minutesIn(s.time) - nowMin;
  const utc = Math.floor(now / 60_000) % 1440;
  const off = (ahead: number) => {
    const d = (((nowMin - ahead - utc) % 1440) + 1440) % 1440;
    return Math.min(d, 1440 - d);
  };
  const ahead = [...clocks.values()].reduce((best, a) => (off(a) < off(best) ? a : best));
  return (s) => minutesIn(s.time) - (clocks.get(s) ?? ahead) - (nowMin - ahead);
}

/** Where the group is on a day: that day's first pinned stop, else the last one before it, else the first after. */
export function anchorOf(days: Pick<Day, "stops">[], dayIdx: number): LatLng | null {
  const pins = (d: Pick<Day, "stops"> | undefined) => {
    const min = minutesOfDay(d?.stops ?? []);
    return (d?.stops ?? []).filter((s) => s.coords).sort((a, b) => min(a) - min(b));
  };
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
 * The zone the group is in at a moment of a day (0-based) with a flight in it: that of the last pinned stop whose time
 * has come, so the clock is New York's once the plane has landed there. Null for any other day.
 */
function zoneNow(trip: { startDate: string; days?: Pick<Day, "stops">[] }, dayIdx: number, now: Date): string | null {
  const stops = trip.days?.[Math.max(0, Math.min((trip.days?.length ?? 1) - 1, dayIdx))]?.stops ?? [];
  const clocks = dayClocks(stops, now.getTime());
  if (!clocks) return null;
  const [y, m, d] = trip.startDate.split("-").map(Number);
  const nowMin = now.getTime() / 60_000 - Date.UTC(y, m - 1, d + dayIdx) / 60_000;
  const utc = (s: Stop) => minutesIn(s.time) - clocks.get(s)!;
  const pinned = stops.filter((s) => s.coords).sort((a, b) => utc(a) - utc(b));
  const at = pinned.filter((s) => utc(s) <= nowMin).pop() ?? pinned[0];
  return zoneFor(at.coords!);
}

/**
 * `now` as the clock reads where the trip is. Which day it is there is worked out from the zone the trip
 * starts in; the time of day then comes from the zone of that day, and on a day with a flight from where the group is.
 */
export function tripClock(trip: { startDate: string; days?: Pick<Day, "stops">[] }, now: Date): Date {
  if (!zoneAt || !trip.days?.length) return now;
  const start = zoneOfDay(trip.days, 0);
  if (!start) return now;
  const first = clockIn(start, now);
  const at = dayNumber(trip.startDate, first);
  const zone = zoneNow(trip, at, now) ?? zoneOfDay(trip.days, at) ?? start;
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

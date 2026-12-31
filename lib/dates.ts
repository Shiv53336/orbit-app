import { comeIndex, minutesOfDay, tripClock, tripMinutes } from "./tripClock";
import type { Day, Stop, Trip } from "./types";
import { going } from "./skipped";

const DAY_MS = 86_400_000;

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Whole calendar days from b to a (DST-safe). */
export function diffDays(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY_MS);
}

export function dayDate(trip: Pick<Trip, "startDate">, dayNumber: number): Date {
  return addDays(parseISODate(trip.startDate), dayNumber - 1);
}

/**
 * 1-based trip day for "now"; may be < 1 (not started) or > length (finished).
 * "Now" is read where the trip is, not where the phone is (lib/tripClock.ts), when the trip's days are given.
 */
export function todayIndex(trip: Pick<Trip, "startDate"> & { days?: Day[] }, now: Date): number {
  return diffDays(tripClock(trip, now), parseISODate(trip.startDate)) + 1;
}

/**
 * Day 1 of a trip whose dates nobody has picked yet. It is a real date, so far off that the trip is never live, over or
 * due for a reminder, here or on the server. It is not shown to anyone: the words below say "Day 2" and "No dates yet".
 */
export const NO_DATES = "2999-01-01";
export const hasDates = (trip: Pick<Trip, "startDate">): boolean => trip.startDate < NO_DATES;
/** Which day of a trip without dates this is, or 0 for a date like any other */
export const dayWithoutDate = (d: Date): number => (d.getFullYear() >= 2999 ? diffDays(d, parseISODate(NO_DATES)) + 1 : 0);

export type TripPhase =
  | { phase: "upcoming"; inDays: number }
  | { phase: "live"; day: number }
  | { phase: "done"; daysAgo: number };

export function tripPhase(trip: Pick<Trip, "startDate" | "days">, now: Date): TripPhase {
  const idx = todayIndex(trip, now);
  if (idx < 1) return { phase: "upcoming", inDays: 1 - idx };
  if (idx > trip.days.length) return { phase: "done", daysAgo: idx - trip.days.length };
  return { phase: "live", day: idx };
}

export function phaseLabel(p: TripPhase): { label: string; tone: "live" | "soon" | "done" } {
  if (p.phase === "upcoming" && isOpen(p.inDays)) return { label: "No dates yet", tone: "soon" };
  if (p.phase === "live") return { label: `Live · Day ${p.day}`, tone: "live" };
  if (p.phase === "upcoming") return { label: p.inDays === 1 ? "Starts tomorrow" : `Starts in ${p.inDays} days`, tone: "soon" };
  return { label: "Completed", tone: "done" };
}

/** So many days ahead that it can only be a trip without dates */
const isOpen = (inDays: number) => inDays > 300_000;

/** Live trips first, then upcoming (soonest first), then finished (most recent first). */
export function sortTripsByPhase<T extends Pick<Trip, "startDate" | "days">>(trips: T[], now: Date): T[] {
  const rank = (t: T) => {
    const p = tripPhase(t, now);
    if (p.phase === "live") return 0;
    if (p.phase === "upcoming") return 1 + p.inDays / 100_000;
    return 2 + p.daysAgo / 100_000;
  };
  return [...trips].sort((a, b) => rank(a) - rank(b));
}

/** Up to this time a night still belongs to the evening before */
const NIGHT_UNTIL = 4 * 60;

/**
 * Which day of the trip a photo was taken on, by the clock there (lib/photoDay.ts takenWall), or null outside the trip.
 * After midnight it is still the evening before, on the trip's last night too, unless the new day has already begun:
 * a stop at 3:00 AM.
 */
export function dayForTimestamp(trip: Pick<Trip, "startDate" | "days">, ts: number | Date): number | null {
  const at = new Date(ts);
  const idx = diffDays(at, parseISODate(trip.startDate)) + 1;
  const min = at.getHours() * 60 + at.getMinutes();
  if (min < NIGHT_UNTIL && idx >= 2 && idx <= trip.days.length + 1 && !trip.days[idx - 1]?.stops?.some((s) => minutesOf(s.time) <= min)) return idx - 1;
  return idx >= 1 && idx <= trip.days.length ? idx : null;
}

/**
 * How this person's phone writes dates and times. Orbit's words are English everywhere, but the day came
 * before the month only for Americans, and every clock was 12-hour: "Dec 18, 4:30 PM" for a traveller whose
 * phone says "18 Dec, 16:30". The order of day and month and the 12 or 24 hour clock now follow the phone's
 * region; the month and weekday names stay English. Without a phone to ask (the server, tests): US style.
 */
export function dateStyle(language: string | undefined = typeof navigator === "undefined" ? undefined : navigator.language): { locale: "en-US" | "en-GB"; h24: boolean } {
  if (!language) return { locale: "en-US", h24: false };
  let h24 = false;
  let dayFirst = !/^en-(US|CA|PH)$/i.test(language) && !/-(US|CA|PH)$/i.test(language);
  try {
    const cycle = new Intl.DateTimeFormat(language, { hour: "numeric" }).resolvedOptions().hourCycle;
    h24 = cycle === "h23" || cycle === "h24";
    // The phone's own order, when it can be read: where "2" (the day) comes in 2 January
    const parts = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" }).formatToParts(new Date(2027, 0, 2)).filter((p) => p.type === "day" || p.type === "month");
    if (parts.length === 2) dayFirst = parts[0].type === "day";
  } catch {
    /* a language tag this phone doesn't know: the guess above stands */
  }
  return { locale: dayFirst ? "en-GB" : "en-US", h24 };
}

let style: ReturnType<typeof dateStyle> | null = null;
/** The clock this phone is set to, or this person chose (lib/clock.ts); null: the one of their language */
let clock24: boolean | null = null;
export function setClock24(h24: boolean | null) {
  clock24 = h24;
}
const fmtStyle = () => {
  style ??= dateStyle();
  return clock24 === null ? style : { ...style, h24: clock24 };
};
/** For tests: read the phone's language again. */
export function forgetDateStyle() {
  style = null;
}

export function fmtMonthDay(d: Date): string {
  if (dayWithoutDate(d)) return `Day ${dayWithoutDate(d)}`;
  return d.toLocaleDateString(fmtStyle().locale, { month: "short", day: "numeric" });
}

export function fmtWeekdayMonthDay(d: Date): string {
  if (dayWithoutDate(d)) return `Day ${dayWithoutDate(d)}`;
  return d.toLocaleDateString(fmtStyle().locale, { weekday: "short", month: "short", day: "numeric" });
}

/** The first and last day on a ticket: "Tue 5 Jan", or "Tue Jan 5", never with a comma */
export const ticketDay = (d: Date): string => fmtWeekdayMonthDay(d).replace(",", "");

/**
 * Longest trip Orbit plans: the calendar stops a range here, and an imported plan can't run past it.
 * 60, because Hajj packages and long overland trips run 40 days or more.
 */
export const MAX_TRIP_DAYS = 60;

/** Days from one ISO date to another, counting both (the same day is 1). */
export function spanDays(startISO: string, endISO: string): number {
  return diffDays(parseISODate(endISO), parseISODate(startISO)) + 1;
}

/** The coming Friday to Monday, for a long-weekend suggestion. On a Friday it's next week's. */
export function nextLongWeekend(today: Date): { start: string; end: string } {
  const friday = addDays(startOfDay(today), (5 - today.getDay() + 7) % 7 || 7);
  return { start: toISODate(friday), end: toISODate(addDays(friday, 3)) };
}

/** ISO date of the trip's last day. */
export function tripEndISO(trip: Pick<Trip, "startDate" | "days">): string {
  return toISODate(addDays(parseISODate(trip.startDate), Math.max(1, trip.days.length) - 1));
}

/**
 * How many days come in front of the plan at new dates (minus: how many go). The trip of 20 to 28 January that starts on
 * the 19th gets its empty day at the start, so what was planned for the 20th stays on the 20th. A trip that moves as a
 * whole, both ends the same way, takes its plan along: 0, day 1 stays day 1.
 */
export function daysInFront(trip: Pick<Trip, "startDate" | "days">, start: string, end: string): number {
  if (!hasDates(trip) || !hasDates({ startDate: start })) return 0;
  const front = spanDays(start, trip.startDate) - 1;
  const last = tripEndISO(trip);
  const back = spanDays(last, end) - 1;
  // No day in common, or both ends later, or both earlier: the whole trip has moved
  if (!front || start > last || end < trip.startDate || (front < 0 && back > 0) || (front > 0 && back < 0)) return 0;
  return front;
}

/** Where a trip stands, in the same words everywhere: "Live · Day 3 of 9", "Starts in 7 days", "Trip done". */
export function tripStatusText(trip: Pick<Trip, "startDate" | "days">, now: Date): string {
  const p = tripPhase(trip, now);
  if (p.phase === "live") return `Live · Day ${p.day} of ${trip.days.length}`;
  if (p.phase === "done") return "Trip done";
  if (!hasDates(trip)) return "No dates yet";
  return p.inDays === 1 ? "Starts tomorrow" : `Starts in ${p.inDays} days`;
}

/** "Dec 13 – Dec 16", or with the year "Dec 13 – Dec 16, 2026" ("Dec 30, 2026 – Jan 2, 2027" across a new year). */
export function fmtDateRange(startISO: string, endISO: string, withYear = false): string {
  if (startISO >= NO_DATES) return "No dates yet";
  const a = parseISODate(startISO);
  const b = parseISODate(endISO);
  const md = (d: Date) => fmtMonthDay(d);
  if (!withYear) return startISO === endISO ? md(a) : `${md(a)} – ${md(b)}`;
  if (startISO === endISO) return `${md(a)}, ${a.getFullYear()}`;
  return a.getFullYear() === b.getFullYear() ? `${md(a)} – ${md(b)}, ${b.getFullYear()}` : `${md(a)}, ${a.getFullYear()} – ${md(b)}, ${b.getFullYear()}`;
}

export function fmtTripRange(trip: Pick<Trip, "startDate" | "days">): string {
  const n = trip.days.length;
  if (!hasDates(trip)) return `${n} ${n === 1 ? "day" : "days"}, no dates yet`;
  const start = parseISODate(trip.startDate);
  const end = addDays(start, n - 1);
  const range = n === 1 ? fmtMonthDay(start) : `${fmtMonthDay(start)} – ${fmtMonthDay(end)}`;
  return `${range} · ${n} ${n === 1 ? "day" : "days"}`;
}

export function fmtTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h)) return hhmm;
  if (fmtStyle().h24) return `${String(h).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}`;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m || 0).padStart(2, "0")} ${suffix}`;
}

/** The time of a moment, on this phone's clock and the way it writes times: "8:05 AM", "08:05" */
export const fmtClock = (d: Date): string => fmtTime(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);

/** Minutes since midnight (may run past 24h after a delay) -> "4:30 PM", "1:15 AM". Which night is clear from the rest of the day. */
export function fmtMinutes(total: number): string {
  const min = ((total % 1440) + 1440) % 1440;
  const hhmm = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  return fmtTime(hhmm);
}

/** "30 min", "1 hour", "2 h 30 min": how Running late says how long, in its buttons, its reasons and its messages. */
export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (m === 60) return "1 hour";
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** "29 Dec, 4:30 AM": the time as everywhere else, with no zero in front */
export function fmtDateTime(ts: number): string {
  const d = new Date(ts);
  return `${fmtMonthDay(d)}, ${fmtClock(d)}`;
}

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** A day's stops in the order they come. By the clock, and on a day with a flight across time zones by the real time: a landing is after its take-off. */
export function sortStops(stops: Stop[]): Stop[] {
  const min = minutesOfDay(stops);
  return [...stops].sort((a, b) => min(a) - min(b));
}

export type StopStatus = "completed" | "now" | "upcoming";

/**
 * Status is derived from the clock, never stored:
 * - past days: completed; future days: upcoming
 * - today: the latest stop that has started is "now" (the last stop of the day stays
 *   "now" until midnight — it's usually where you're staying), earlier ones completed.
 */
export function stopStatuses(trip: Pick<Trip, "startDate"> & { days?: Day[] }, dayNumber: number, day: Day, now: Date): StopStatus[] {
  const offset = dayNumber - todayIndex(trip, now);
  if (offset < 0) return day.stops.map(() => "completed");
  if (offset > 0) return day.stops.map(() => "upcoming");
  const nowMin = tripMinutes(trip, now);
  const current = comeIndex(day.stops, nowMin, now.getTime());
  return day.stops.map((_, i) => (i < current ? "completed" : i === current ? "now" : "upcoming"));
}

export function fmtCountdown(fromMin: number, toMin: number): string {
  const diff = Math.max(0, toMin - fromMin);
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h === 0) return `in ${m}m`;
  return m === 0 ? `in ${h}h` : `in ${h}h ${m}m`;
}

/**
 * A stretch of days in words: "27 to 30 December", "31 Dec to 2 Jan", or one day, "27 December". The day and the
 * month stand in the order the phone's language uses ("December 27 to 30").
 */
export function fmtSpan(startISO: string, endISO: string): string {
  const a = parseISODate(startISO);
  const b = parseISODate(endISO);
  const day = dayWithoutDate(a);
  if (day) return startISO === endISO ? `Day ${day}` : `Days ${day} to ${dayWithoutDate(b)}`;
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const { locale } = fmtStyle();
  const word = (d: Date, month: "long" | "short") => d.toLocaleDateString(locale, { day: "numeric", month });
  if (startISO === endISO) return word(a, "long");
  if (!sameMonth) return `${word(a, "short")} to ${word(b, "short")}`;
  return locale === "en-GB" ? `${a.getDate()} to ${word(b, "long")}` : `${word(a, "long")} to ${b.getDate()}`;
}

/** A day in full, in the phone's order: "Monday 28 December", "Monday, December 28". */
export function dayLabel(d: Date, loc: string = fmtStyle().locale): string {
  if (dayWithoutDate(d)) return `Day ${dayWithoutDate(d)}`;
  const weekday = d.toLocaleDateString(loc, { weekday: "long" });
  const date = d.toLocaleDateString(loc, { day: "numeric", month: "long" });
  return loc === "en-US" ? `${weekday}, ${date}` : `${weekday} ${date}`;
}

/** A stretch of days with its year: "5 to 6 January 2024" */
export function fmtSpanYear(startISO: string, endISO: string): string {
  return dayWithoutDate(parseISODate(startISO)) ? fmtSpan(startISO, endISO) : `${fmtSpan(startISO, endISO)}${fmtStyle().locale === "en-GB" ? "" : ","} ${endISO.slice(0, 4)}`;
}

/** The dates of a whole trip: "27 to 30 December", or "4 days, dates to pick" */
export function tripSpan(trip: Pick<Trip, "startDate" | "days">): string {
  const n = trip.days.length;
  return hasDates(trip) ? fmtSpan(trip.startDate, tripEndISO(trip)) : `${n} ${n === 1 ? "day" : "days"}, dates to pick`;
}

/**
 * A trip's dates in a list of trips, with the year where it is not this one: the same tour runs every December.
 * `past`: always with it.
 */
export function tripWhen(trip: Pick<Trip, "startDate" | "days">, now: Date, past = false): string {
  if (!hasDates(trip)) return tripSpan(trip);
  const end = tripEndISO(trip);
  return (past || end.slice(0, 4) !== String(now.getFullYear()) ? fmtSpanYear : fmtSpan)(trip.startDate, end);
}

/** "30 Dec 2025", or "Dec 30, 2025" where the month comes first */
export function fmtDayYear(iso: string): string {
  return parseISODate(iso).toLocaleDateString(fmtStyle().locale, { day: "numeric", month: "short", year: "numeric" });
}

/** How far each day of the trip has got, 0 to 1: a day that is over is 1, today is the share of its stops ticked off. */
export function dayProgress(trip: Pick<Trip, "startDate" | "days">, now: Date): number[] {
  const phase = tripPhase(trip as Trip, now);
  if (phase.phase === "done") return trip.days.map(() => 1);
  if (phase.phase !== "live") return trip.days.map(() => 0);
  return trip.days.map((d, i) => {
    const stops = going(d.stops);
    return i + 1 < phase.day ? 1 : i + 1 > phase.day || !stops.length ? 0 : stops.filter((s) => s.done).length / stops.length;
  });
}

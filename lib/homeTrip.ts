import { bookingStatus } from "./bookings";
import { diffDays, fmtDayYear, fmtSpan, fmtTime, hasDates, minutesOf, parseISODate, sortStops, tripEndISO, tripPhase, tripSpan } from "./dates";
import { dayTotalsIn, roadsToCome, settledLeg } from "./dayNumbers";
import { dayRoute, type LegInfo } from "./geo";
import { liveStop, type LiveStop } from "./liveStop";
import type { Booking, ChecklistItem, Stop, Trip } from "./types";
import { going } from "./skipped";

/** What Home says about a trip: worked out here, so the screen only draws it. */

type Plan = Pick<Trip, "startDate" | "days">;

export interface DayView {
  /** 1-based */
  day: number;
  stops: Stop[];
  done: number;
  /** The day's distance as the Plan counts it; null when no two stops have a pin, and until its roads are known: Home fetches none, and a guess here would be another number than on the map */
  route: { km: number; estimated: boolean } | null;
}

export interface TodayView extends DayView {
  at: LiveStop;
  /** Where the next stop stands in the day, from 0; -1 when nothing is left */
  index: number;
  /** The way to the next stop from the one before it. Null for the day's first stop, and when Orbit can't know it (yet: see `route`). */
  leg: LegInfo | null;
}

export function dayView(trip: Plan, day: number): DayView {
  const d = trip.days[day - 1];
  const stops = sortStops(going(d?.stops ?? []));
  const total = d ? dayTotalsIn(trip.days, day - 1) : null;
  return { day, stops, done: stops.filter((s) => s.done).length, route: total?.known && total.km > 0 && !roadsToCome(trip.days, day - 1) ? { km: total.km, estimated: total.estimated } : null };
}

/** `canEdit`: whether this person can tick stops, see liveStop */
export function todayView(trip: Plan, now: Date, canEdit?: boolean): TodayView | null {
  const at = liveStop(trip, now, canEdit);
  const phase = tripPhase(trip, now);
  if (!at || phase.phase !== "live") return null;
  const view = dayView(trip, phase.day);
  const index = at.stop ? view.stops.findIndex((s) => s.id === at.stop!.id) : -1;
  const leg = index > 0 ? settledLeg(dayRoute(view.stops).legs[index - 1], view.stops[index - 1], view.stops[index]) : null;
  // A pin in the wrong place gives a distance that can't be right: better none
  return { ...view, at, index, leg: leg && !leg.suspect ? leg : null };
}

/** What to say when no stop is left to go to. For someone who can't tick them, some may still stand open. */
export const todayOver = (stops: Pick<Stop, "done">[]): string => (stops.every((s) => s.done) ? "Today is done" : "That was today's last stop");

/** Of the trips that are on today, the one to lead Home: with a stop still to come, then with a day that is done, then an empty one. Otherwise they stay in order. */
export function leadFirst<T extends Plan>(live: T[], now: Date): T[] {
  const rank = (t: T) => {
    const at = liveStop(t, now);
    return at?.stop ? 0 : at?.count ? 1 : 2;
  };
  return [...live].sort((a, b) => rank(a) - rank(b));
}

/** "2 of 5 days planned", and what people would say for none and for all of them */
export function plannedWords(planned: number, total: number): string {
  if (!planned) return "Nothing planned yet";
  if (planned < total) return `${planned} of ${total} days planned`;
  return total === 1 ? "The day is planned" : total === 2 ? "Both days planned" : `All ${total} days planned`;
}

/** The first day with nothing on it. `blank`: no day has anything yet, so the plan's own start page is the better way in. */
export function firstEmptyDay(trip: Pick<Trip, "days">): { day: number; blank: boolean } | null {
  const i = trip.days.findIndex((d) => !d.stops.length);
  return i < 0 ? null : { day: i + 1, blank: trip.days.every((d) => !d.stops.length) };
}

/** "in 40 min", "in 4 h 40 min", "now" */
export function inWords(minutes: number): string {
  if (minutes <= 0) return "now";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `in ${[h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ")}`;
}

/** "9:00" or "13:30": the clock without AM and PM, for the row of dots where every letter counts */
export function shortClock(hhmm: string): string {
  return fmtTime(hhmm).replace(/\s?[AP]M$/i, "");
}

/** "2 to 3 October", with the year for a trip of an earlier one or more than a year ahead */
export function spanOf(trip: Plan, now: Date): string {
  if (!hasDates(trip)) return tripSpan(trip);
  const end = tripEndISO(trip);
  const start = parseISODate(trip.startDate);
  const year = start.getFullYear();
  if (year >= now.getFullYear() && diffDays(start, now) <= 365) return fmtSpan(trip.startDate, end);
  if (parseISODate(end).getFullYear() === year) return `${fmtSpan(trip.startDate, end)}, ${year}`;
  // Over New Year each end has its own: "30 Dec 2025 to 1 Jan 2026"
  return `${fmtDayYear(trip.startDate)} to ${fmtDayYear(end)}`;
}

/** A time or a distance never breaks over two lines ("11:00" / "AM") */
export const oneLine = (s: string): string => s.replace(/ /g, "\u00a0");

const CLOCK = /\b(\d{1,2})(?:[:.]([0-5]\d))?\s*([ap])\.?\s?m\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/gi;
const EARLY = /\b\d+\s*(?:min(?:ute)?s?|h(?:ou)?rs?)\s+(?:early|before|ahead|prior)\b/i;

/**
 * True when the stop's own words ask for it earlier than `due` (minutes of the day): "Reach the station by 10:45 AM"
 * on a train at 11:15, "Reach 45 min early for seats", a booked time before the place closes. "Leave by" worked out
 * from the clock would then send the group off too late.
 */
export function asksEarlier(stop: Pick<Stop, "note" | "noteEn" | "chips" | "time" | "fixedTime">, due: number): boolean {
  if (stop.fixedTime && minutesOf(stop.time) < due) return true;
  const words = [stop.note, stop.noteEn, ...(stop.chips ?? []).map((c) => c.text)].filter(Boolean).join(" \n ");
  if (EARLY.test(words)) return true;
  for (const m of words.matchAll(CLOCK)) {
    const at = m[3] ? ((Number(m[1]) % 12) + (m[3].toLowerCase() === "p" ? 12 : 0)) * 60 + Number(m[2] ?? 0) : Number(m[4]) * 60 + Number(m[5]);
    if (at < due) return true;
  }
  return false;
}

/** One line of "Before you go": a booking still to make or something on a checklist. */
export interface PrepLine {
  id: string;
  kind: "booking" | "checklist";
  text: string;
  done: boolean;
  urgent: boolean;
}

/** Everything on the trip's own To-do, open ones first: urgent bookings, the other bookings, then the checklists. */
export function prepLines(bookings: Booking[], checklist: ChecklistItem[]): PrepLine[] {
  const rank = { Urgent: 0, "Book Early": 1, Optional: 3 } as const;
  const lines = [
    ...bookings.map((b) => ({ id: b.id, kind: "booking" as const, text: b.title, done: bookingStatus(b) === "booked", urgent: b.tag === "Urgent", rank: rank[b.tag] ?? 1, at: b.createdAt })),
    ...checklist.map((c) => ({ id: c.id, kind: "checklist" as const, text: c.text, done: c.done, urgent: !!c.urgent, rank: c.urgent ? 0 : 2, at: c.createdAt })),
  ];
  return lines.sort((a, b) => Number(a.done) - Number(b.done) || a.rank - b.rank || a.at - b.at).map(({ id, kind, text, done, urgent }) => ({ id, kind, text, done, urgent }));
}

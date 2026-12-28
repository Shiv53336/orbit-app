import { closingMin } from "./dayTimes";
import { bookingStatus } from "./bookings";
import { fmtDuration, fmtMinutes, fmtSpan, fmtTime, minutesOf, parseISODate, sortStops, tripEndISO, tripPhase } from "./dates";
import { lateLine } from "./cutoff";
import { dayTotals } from "./dayNumbers";
import { dayRoute, type LegInfo } from "./geo";
import { liveStop, type LiveStop } from "./liveStop";
import type { Booking, ChecklistItem, Stop, Trip } from "./types";

/** What Home says about a trip: worked out here, so the screen only draws it. */

type Plan = Pick<Trip, "startDate" | "days">;

export interface DayView {
  /** 1-based */
  day: number;
  stops: Stop[];
  done: number;
  /** The day's distance as the Plan counts it; null when no two stops have a pin */
  route: { km: number; estimated: boolean } | null;
}

export interface TodayView extends DayView {
  at: LiveStop;
  /** Where the next stop stands in the day, from 0; -1 when nothing is left */
  index: number;
  /** The way to the next stop from the one before it. Null for the day's first stop, and when Orbit can't know it. */
  leg: LegInfo | null;
}

export function dayView(trip: Plan, day: number): DayView {
  const d = trip.days[day - 1];
  const stops = sortStops(d?.stops ?? []);
  const total = d ? dayTotals(d) : null;
  return { day, stops, done: stops.filter((s) => s.done).length, route: total?.known && total.km > 0 ? { km: total.km, estimated: total.estimated } : null };
}

export function todayView(trip: Plan, now: Date): TodayView | null {
  const at = liveStop(trip, now);
  const phase = tripPhase(trip, now);
  if (!at || phase.phase !== "live") return null;
  const view = dayView(trip, phase.day);
  const index = at.stop ? view.stops.findIndex((s) => s.id === at.stop!.id) : -1;
  const leg = index > 0 ? dayRoute(view.stops).legs[index - 1] : null;
  // A pin in the wrong place gives a distance that can't be right: better none
  return { ...view, at, index, leg: leg && !leg.suspect ? leg : null };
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

/** "2 to 3 October", with the year once it is no longer this one */
export function spanOf(trip: Plan, now: Date): string {
  const span = fmtSpan(trip.startDate, tripEndISO(trip));
  const year = parseISODate(trip.startDate).getFullYear();
  return year < now.getFullYear() ? `${span}, ${year}` : span;
}

/** How close a stop has to be before "Leave by" is worth a card of its own */
const LEAVE_WITHIN = 3 * 60;

/** A time or a distance never breaks over two lines ("11:00" / "AM") */
export const oneLine = (s: string): string => s.replace(/ /g, "\u00a0");

/**
 * When to leave for the next stop, from where the group is and with the drive between: to be there at its planned
 * time, and once that can't be made, by the rule of the line on the Plan (lib/cutoff.ts lateLine): before it closes,
 * or how late it will be. Null when the drive isn't known, or the stop is still hours away.
 */
export function leaveCard(trip: Plan, now: Date): { stop: Stop; title: string; when: string; leg: LegInfo | null; late: boolean } | null {
  const today = todayView(trip, now);
  if (!today) return null;
  const { stops } = today;
  const nowMin = today.at.nowMin;
  let from = -1;
  stops.forEach((s, i) => {
    if (s.done || minutesOf(s.time) <= nowMin) from = i;
  });
  const to = stops.findIndex((s, i) => i > from && !s.done);
  if (from < 0 || to < 0) return null;
  const stop = stops[to];
  if (minutesOf(stop.time) - nowMin > LEAVE_WITHIN) return null;
  const legs = dayRoute(stops).legs.slice(from, to);
  let drive = 0;
  for (const l of legs) {
    if (!l || l.suspect) return null;
    drive += l.minutes;
  }
  const leg = legs.length === 1 ? legs[0] : null;
  const planned = minutesOf(stop.time) - drive;
  if (planned >= nowMin) return { stop, leg, late: false, title: `Leave by ${fmtMinutes(planned)}`, when: `at ${oneLine(fmtTime(stop.time))}` };
  const line = lateLine(stop, "", drive, nowMin)!;
  if (line.tone === "ok") return { stop, leg, late: false, title: `Leave by ${fmtMinutes(closingMin(stop)! - drive)}`, when: `closes at ${oneLine(fmtTime(stop.closesAt!))}` };
  const eta = nowMin + drive;
  return { stop, leg, late: true, title: "Leave now", when: `you arrive ${eta >= 24 * 60 ? "after midnight" : `around ${oneLine(fmtMinutes(eta))}`}, ${stop.closesAt ? "after it closes" : `${oneLine(fmtDuration(line.late))} late`}` };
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
    ...checklist.map((c) => ({ id: c.id, kind: "checklist" as const, text: c.text, done: c.done, urgent: false, rank: 2, at: c.createdAt })),
  ];
  return lines.sort((a, b) => Number(a.done) - Number(b.done) || a.rank - b.rank || a.at - b.at).map(({ id, kind, text, done, urgent }) => ({ id, kind, text, done, urgent }));
}

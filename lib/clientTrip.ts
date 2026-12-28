/**
 * The agency's Home and its New client trip, without the screens: what needs the agency today, how a read
 * itinerary becomes the days of a new trip, which dates clash with a trip already planned, and what a price
 * typed on a new trip does to a payment plan that came along with a copy.
 */
import { needsAttention } from "./agency";
import { MAX_TRIP_DAYS, addDays, diffDays, parseISODate, toISODate, tripEndISO, tripPhase } from "./dates";
import { applyImport, planImport, type PickedStop } from "./import/apply";
import { draftStartDate } from "./import/parse";
import { nameForPlan, type ImportDraft } from "./import/draft";
import { planProblem } from "./pay/plan";
import type { DoToday, PastedPerson, SkippedPerson } from "./people";
import type { Booking, CurrencyCode, Day, Trip, TripPay } from "./types";
import { cellsBefore } from "./week";

/** "40 min", "2 h", "1 h 40 min": a stretch of time as a person would say it on a ticket. */
export function longDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (!h) return `${rest} min`;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

// ---------------------------------------------------------------------------
// Needs you today
// ---------------------------------------------------------------------------

/** One line of "Needs you today": the app's own "Do today" lines, and bookings marked urgent that are still open. */
export interface HomeNeed {
  key: string;
  kind: DoToday["kind"] | "book";
  trip: Trip;
  title: string;
  text: string;
  /** What tapping it does, for screen readers: "Remind", "Ask", "Book" */
  action: string;
  urgent: boolean;
}

/** Urgent bookings are asked about for the trip that is on and for trips this close, as IDs are (lib/people.ts) */
export const NEED_DAYS = 30;

/** The trips whose bookings the agency's Home reads: on now, or starting within a month. */
export function bookingTrips(trips: Trip[], now: Date, max = 8): Trip[] {
  return trips
    .filter((t) => {
      const p = tripPhase(t, now);
      return p.phase === "live" || (p.phase === "upcoming" && p.inDays <= NEED_DAYS);
    })
    .slice(0, max);
}

/**
 * Everything that needs the agency today, most pressing first: someone missing from a roll call, then bookings
 * that can't wait, then money, IDs and people who haven't joined. `todo` is lib/people.ts doToday, unchanged, so
 * the phone and the desk never disagree; `bookings` holds each trip's own, once they have loaded.
 */
export function homeNeeds(todo: DoToday[], trips: Trip[], bookings: Record<string, Booking[] | undefined>, now: Date): HomeNeed[] {
  const urgent: HomeNeed[] = [];
  for (const trip of bookingTrips(trips, now)) {
    const found = needsAttention(trip, bookings[trip.id] ?? [], []).find((a) => a.key === "urgent");
    if (!found) continue;
    const one = found.title.startsWith("1 ");
    urgent.push({ key: `${trip.id}:book`, kind: "book", trip, title: one ? `Book: ${found.text}` : found.title, text: one ? trip.name : `${trip.name}: ${found.text}`, action: "Book", urgent: true });
  }
  return [...todo.filter((d) => d.kind === "roll"), ...urgent, ...todo.filter((d) => d.kind !== "roll")];
}

// ---------------------------------------------------------------------------
// A read itinerary becomes the days of a new trip
// ---------------------------------------------------------------------------

/**
 * Which day of the new trip each day of the plan is, and how many days the trip gets. The plan's first day is
 * day 1 whatever it is called there; a gap in its dates ("5 Jan, 7 Jan") or its day numbers stays a gap.
 */
export function planDays(draft: ImportDraft): { targets: number[]; count: number } {
  const first = draft.days[0];
  if (!first) return { targets: [], count: 0 };
  const dated = draft.days.every((d) => d.date);
  const at = draft.days.map((d) => (dated ? diffDays(parseISODate(d.date!), parseISODate(first.date!)) : d.day - first.day) + 1);
  // Dates or numbers that run backwards say nothing: then the days follow each other
  const steady = at.every((n, i) => i === 0 || n > at[i - 1]);
  const targets = (steady ? at : draft.days.map((_, i) => i + 1)).map((n) => Math.max(1, Math.min(MAX_TRIP_DAYS, n)));
  return { targets, count: Math.max(...targets) };
}

/** A stop as the reader found it, with the index of its day in the draft and the map pin found so far. */
export type ReadStop = Omit<PickedStop, "day"> & { dayIdx: number };

/** The new trip's days: every stop of the plan on its day, counted from the first day the agency picked. */
export function daysFromPlan(draft: ImportDraft, stops: ReadStop[], startISO: string): Day[] {
  const { targets, count } = planDays(draft);
  const blank = { startDate: startISO, days: Array.from({ length: Math.max(1, count) }, (): Day => ({ title: "", stops: [] })) };
  // The plan's own dates are left out: the agency has just said when the trip starts
  const flat: ImportDraft = { ...draft, days: draft.days.map((d, i) => ({ ...d, date: null, day: targets[i] })) };
  const plan = planImport(blank, flat);
  return applyImport(
    blank,
    flat,
    plan,
    stops.map(({ dayIdx, ...s }) => ({ ...s, day: targets[dayIdx] })),
  ).days;
}

/** The plan's own first day, when it is still to come. An itinerary from an earlier year picks nothing. */
export function planStart(draft: ImportDraft, todayISO: string): { start: string | null; said: { from: string; to: string } | null } {
  const from = draftStartDate(draft);
  if (!from) return { start: null, said: null };
  const to = toISODate(addDays(parseISODate(from), Math.max(1, planDays(draft).count) - 1));
  return { start: from >= todayISO ? from : null, said: { from, to } };
}

/** What to call a trip read from a plan: its own words, else when it starts; "" when it says neither, for the agency to fill in. */
export function planName(draft: ImportDraft, startISO: string | null): string {
  const at = startISO ?? "2000-01-01";
  const name = nameForPlan(draft, at);
  return !startISO && name === nameForPlan({ title: "", days: [] }, at) ? "" : name;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** The last day of a trip that starts on `startISO` and runs `days` days. */
export function lastDay(startISO: string, days: number): string {
  return toISODate(addDays(parseISODate(startISO), Math.max(1, days) - 1));
}

/** The agency's trips that run on any of these days, soonest first. Trips that are over don't count. */
export function clashes(trips: Trip[], startISO: string, days: number, now: Date): Trip[] {
  const end = lastDay(startISO, days);
  return trips.filter((t) => tripPhase(t, now).phase !== "done" && t.startDate <= end && tripEndISO(t) >= startISO).sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/** A month's days for a calendar whose week starts on `first` (1 is Monday, 7 Sunday): null before the 1st. */
export function monthGrid(year: number, month: number, first = 1): (string | null)[] {
  const lead = cellsBefore(year, month, first);
  const count = new Date(year, month + 1, 0).getDate();
  return [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, i) => toISODate(new Date(year, month, i + 1)))];
}

/** The months to choose from: two before this one (a trip already under way), this one, and the next two years. */
export function monthStrip(now: Date, before = 2, after = 24): { year: number; month: number }[] {
  return Array.from({ length: before + 1 + after }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - before + i, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
}

// ---------------------------------------------------------------------------
// People and price
// ---------------------------------------------------------------------------

/** "12 names, 9 with a mobile number", or null while the box is empty. */
export function namesRead(people: PastedPerson[]): string | null {
  if (!people.length) return null;
  const withPhone = people.filter((p) => p.phone).length;
  return `${people.length} name${people.length === 1 ? "" : "s"}${withPhone ? `, ${withPhone === people.length ? (withPhone === 1 ? "" : "all ") : `${withPhone} `}with a mobile number` : ""}`;
}

/** Who was left out of the list and why, by name: nobody is dropped unseen. */
export function namesSkipped(skipped: SkippedPerson[]): string | null {
  if (!skipped.length) return null;
  return skipped.map((s) => `${s.name} (${s.why === "on_trip" ? "that is you" : "twice in this list"})`).join(", ");
}

/**
 * The payments of a new trip: the price typed for it, on top of what a copy brings along. `copied` is what
 * lib/agency.ts copyExtras makes of the earlier trip's payments: its dates moved, nobody's payments in it. What
 * anyone paid or their own price is left out here too, so an earlier trip's money can never reach the new one.
 * A plan in steps stays while it still adds up; when the new price is less than its steps, the whole price is due
 * on the last date. No price: payments are not set up, as before.
 */
export function newTripPay(price: number | null, currency: CurrencyCode, copied?: TripPay | null): { pay: TripPay | null; stepsDropped: boolean } {
  if (!price) return { pay: null, stepsDropped: false };
  if (!copied) return { pay: { price, currency, due: null, paid: {} }, stepsDropped: false };
  const parts = copied.parts ?? [];
  const same = copied.currency === currency;
  const keep = same && !planProblem(price, parts, copied.due ?? null);
  const { parts: _parts, records: _records, own: _own, tallied: _tallied, paid: _paid, ...rest } = copied;
  return { pay: { ...rest, price, currency, paid: {}, ...(keep && parts.length ? { parts } : {}) }, stepsDropped: !keep && parts.length > 0 };
}

/** The money the agency's trips were last priced in, newest trip first; null when none has a price. */
export function lastCurrency(trips: Pick<Trip, "pay" | "createdAt">[]): CurrencyCode | null {
  return [...trips].filter((t) => t.pay?.price).sort((a, b) => b.createdAt - a.createdAt)[0]?.pay?.currency ?? null;
}

/**
 * The agency's Home and its New client trip, without the screens: what needs the agency today, how a read
 * itinerary becomes the days of a new trip, which dates clash with a trip already planned, and what a price
 * typed on a new trip does to a payment plan that came along with a copy.
 */
import { guests, needsAttention } from "./agency";
import { MAX_TRIP_DAYS, addDays, diffDays, fmtMonthDay, fmtSpan, hasDates, parseISODate, toISODate, tripEndISO, tripPhase } from "./dates";
import { applyImport, planImport, type PickedStop } from "./import/apply";
import { alreadyThere } from "./import/review";
import { draftStartDate } from "./import/parse";
import { nameForPlan, type DraftStop, type ImportDraft } from "./import/draft";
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
 * that can't wait, then money, IDs and people who haven't joined. `todo` is lib/people.ts doToday, unchanged, and
 * the phone and the desk both show this list; `bookings` holds each trip's own, once they have loaded.
 */
export function homeNeeds(todo: DoToday[], trips: Trip[], bookings: Record<string, Booking[] | undefined>, now: Date): DoToday[] {
  const urgent: DoToday[] = [];
  for (const trip of bookingTrips(trips, now)) {
    const found = needsAttention(trip, bookings[trip.id] ?? [], []).find((a) => a.key === "urgent");
    if (!found) continue;
    const one = found.title.startsWith("1 ");
    urgent.push({ key: `${trip.id}:book`, kind: "book", trip, title: one ? `Book: ${found.text}` : found.title, text: one ? trip.name : `${trip.name}: ${found.text}`, action: "Open", urgent: true });
  }
  return [...todo.filter((d) => d.kind === "roll"), ...urgent, ...todo.filter((d) => d.kind !== "roll")];
}

/** A line's button for screen readers: what it does and what about. A booking's title already says "Book:". */
export function needLabel(n: Pick<DoToday, "kind" | "action" | "title" | "text">): string {
  const about = `${n.title}, ${n.text}`;
  return n.kind === "book" && about.startsWith("Book: ") ? `${n.action} the booking: ${about.slice(6)}` : `${n.action}: ${about}`;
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
export type ReadStop = Omit<PickedStop, "day" | "planDrive"> & { dayIdx: number; drive?: DraftStop["drive"] };

/**
 * The stops of a plan put on the trip's days, the plan's first day on day 1 whatever date it had, with days added
 * at the end when it runs longer. A stop without a name, or one that is there already, is not added (applyImport).
 */
export function addPlan(trip: Pick<Trip, "startDate" | "days">, draft: ImportDraft, stops: ReadStop[]): { days: Day[]; added: number; skipped: number } {
  const { targets } = planDays(draft);
  // The plan's own dates are left out: the agency has just said when the trip starts
  const flat: ImportDraft = { ...draft, days: draft.days.map((d, i) => ({ ...d, date: null, day: targets[i] })) };
  return applyImport(
    trip,
    flat,
    planImport(trip, flat),
    stops.map(({ dayIdx, drive, ...s }, at) => {
      // The plan's own km from here to a stop further on, while every stop of that day goes in
      const whole = !!drive && stops.filter((x) => x.dayIdx === dayIdx).length === draft.days[dayIdx].stops.length && stops[at + drive.over]?.dayIdx === dayIdx;
      return { ...s, day: targets[dayIdx], ...(whole ? { planDrive: { km: drive.km, minutes: drive.minutes, to: drive.to, end: at + drive.over } } : {}) };
    }),
  );
}

/** The new trip's days: every stop of the plan on its day, counted from the first day the agency picked. */
export function daysFromPlan(draft: ImportDraft, stops: ReadStop[], startISO: string): Day[] {
  const { count } = planDays(draft);
  return addPlan({ startDate: startISO, days: Array.from({ length: Math.max(1, count) }, (): Day => ({ title: "", stops: [] })) }, draft, stops).days;
}

/** The read stops of a draft, each with the index of its day and no map pin yet. */
export const stopsOf = (draft: ImportDraft): ReadStop[] => draft.days.flatMap((d, dayIdx) => d.stops.map((s) => ({ ...s, dayIdx, coords: null })));

/**
 * What the new trip will really hold of the stops that are kept: how many are saved, and the ones that are not,
 * because the plan has them twice at the same time or they have no name. The ticket counts with this, so it never
 * promises a stop that daysFromPlan leaves out.
 */
export function willSave<S extends ReadStop & { key: string; included: boolean }>(draft: ImportDraft, stops: S[]): { saved: number; twice: Set<string>; unnamed: Set<string> } {
  const { targets } = planDays(draft);
  const kept = stops.filter((s) => s.included);
  const named = kept.filter((s) => s.place.trim());
  const twice = alreadyThere(
    [],
    named.map((s) => ({ key: s.key, day: targets[s.dayIdx], time: s.time, place: s.place, placeEn: s.placeEn, coords: s.coords })),
  );
  return { saved: named.length - twice.size, twice, unnamed: new Set(kept.filter((s) => !s.place.trim()).map((s) => s.key)) };
}

/** "2 written twice and 1 without a name left out", or "" when every stop is saved. */
export function leftOut(twice: number, unnamed: number): string {
  const parts = [twice ? `${twice} written twice` : "", unnamed ? `${unnamed} without a name` : ""].filter(Boolean);
  return parts.length ? `${parts.join(" and ")} left out` : "";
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
  return !startISO && name === dateName(at) ? "" : name;
}

/** The name a trip gets when the plan has none, from its first day: it follows when another day is picked. */
export const dateName = (startISO: string): string => nameForPlan({ title: "", days: [] }, startISO);

/**
 * What a card of "Or copy an earlier trip" says under the name: its dates, and how much is in its plan. Two trips
 * with one name differ in their dates; when those are the same too, in who was on them, and at last in the day
 * they were made.
 */
export function copyCards(trips: Pick<Trip, "id" | "name" | "startDate" | "days" | "members" | "agency" | "ownerId" | "createdAt">[], now: Date): Map<string, { when: string; what: string }> {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const cards = trips.map((t) => {
    const end = tripEndISO(t);
    const year = end.slice(0, 4);
    const stops = t.days.reduce((n, d) => n + d.stops.length, 0);
    return { t, when: !hasDates(t) ? "No dates yet" : `${fmtSpan(t.startDate, end)}${year === String(now.getFullYear()) ? "" : ` ${year}`}`, what: `${plural(t.days.length, "day")}, ${stops ? plural(stops, "stop") : "no stops yet"}` };
  });
  const tell = (more: (t: (typeof cards)[number]["t"]) => string) => {
    const seen = new Map<string, number>();
    const key = (c: (typeof cards)[number]) => [c.t.name.trim().toLowerCase(), c.when, c.what].join("|");
    for (const c of cards) seen.set(key(c), (seen.get(key(c)) ?? 0) + 1);
    for (const [c, twin] of cards.map((c) => [c, seen.get(key(c))! > 1] as const)) if (twin) c.what += `, ${more(c.t)}`;
  };
  tell((t) => plural(guests(t).length, "traveller"));
  tell((t) => `made ${fmtMonthDay(new Date(t.createdAt))}`);
  return new Map(cards.map(({ t, when, what }) => [t.id, { when, what }]));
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

/** The most seats a trip can have: more than any group Orbit takes on one trip */
export const SEATS_LIMIT = 999;
/** The seats typed for a trip, or null while the box is empty or says nothing */
export function readSeats(text: string): number | null {
  const n = Number(text.replace(/\D/g, ""));
  return n > 0 ? Math.min(n, SEATS_LIMIT) : null;
}
/** "12 of 40", or "12" while nobody has said how many can come */
export const seatsTaken = (people: number, seats: number | null | undefined): string => (seats ? `${people} of ${seats}` : String(people));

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

/**
 * A copied payment plan without the dates that have gone already: they were moved along with the trip, and one that
 * lands before today would make everyone overdue on the day the trip is made. `last`: the date for the whole price,
 * or for the balance, that was dropped; `steps`: how many steps before it lost theirs.
 */
export function payDatesAhead(copied: TripPay, todayISO: string): { pay: TripPay; last: string | null; steps: number } {
  const gone = (iso: string | null | undefined): iso is string => !!iso && iso < todayISO;
  const last = gone(copied.due) ? copied.due : null;
  const steps = (copied.parts ?? []).filter((p) => gone(p.due)).length;
  return {
    pay: { ...copied, due: last ? null : (copied.due ?? null), ...(copied.parts ? { parts: copied.parts.map((p) => (gone(p.due) ? { ...p, due: null } : p)) } : {}) },
    last,
    steps,
  };
}

/** A copied payment plan for a trip that has no dates yet: what and in which steps, with every pay date still to be picked. */
export function payWithoutDates(copied: TripPay): { pay: TripPay; had: boolean } {
  const had = !!copied.due || !!copied.parts?.some((p) => p.due);
  return { pay: { ...copied, due: null, ...(copied.parts ? { parts: copied.parts.map((p) => ({ ...p, due: null })) } : {}) }, had };
}
/** What is said about them, on the last question and on the finished ticket */
export const PAY_DATES_LATER = "The pay dates of the earlier trip are left out. Set them in Payments once this trip has dates.";

/** What the finished ticket says about dates a copy had to leave out; "" when it kept them all. */
export function payDatesNote(last: boolean, steps: number): string {
  if (!last && !steps) return "";
  const what = [steps ? `${steps} payment step${steps === 1 ? "" : "s"}` : "", last ? (steps ? "the balance" : "the price") : ""].filter(Boolean).join(" and ");
  const one = last ? !steps : steps === 1;
  return `${what[0].toUpperCase()}${what.slice(1)} ${one ? "has" : "have"} no pay date: the earlier trip's would have gone already. Set ${one ? "it" : "them"} in Payments.`;
}

/** The money the agency's trips were last priced in, newest trip first; null when none has a price. */
export function lastCurrency(trips: Pick<Trip, "pay" | "createdAt">[]): CurrencyCode | null {
  return [...trips].filter((t) => t.pay?.price).sort((a, b) => b.createdAt - a.createdAt)[0]?.pay?.currency ?? null;
}

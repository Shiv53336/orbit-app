/**
 * Orbit on a laptop: the pure parts of the wide-window layout (components/desk, components/AppShell.tsx).
 *
 * Below 768 px nothing here applies and the app is the phone app. From 768 px the app uses the window:
 * ordinary screens sit in a centred column and a trip gets its own wider frame. From 1024 px an agency's
 * home is a desk: its sections on a rail, a table of departures, and the picked trip open beside the table.
 *
 * Every figure in the table comes from what the app already knows about a trip (who joined, what was paid,
 * what "Do today" lists). Nothing is estimated here.
 */
import { joinedCount, payState, travellers, type PayState } from "./agency";
import { andList } from "./crew";
import { NO_DATES, hasDates, parseISODate, toISODate, tripEndISO, tripPhase } from "./dates";
import { payTotals } from "./pay/view";
import type { DoToday } from "./people";
import type { CurrencyCode, Trip } from "./types";

/** From this width the phone layout gives way to the window layout */
export const WIDE_MIN = 768;
/** From this width an agency gets the desk: rail, table and the open trip side by side */
export const DESK_MIN = 1024;

/* ---------- Which layout the shell uses ---------- */

/**
 * "column": a centred column (sign-in, Home, an invite, and every phone).
 * "trip": a trip in the whole window; the trip screen lays itself out.
 * "desk": the agency's rail and table, nothing picked.
 * "desk-trip": the same, with the picked trip open beside the table.
 */
export type ShellLayout = "column" | "trip" | "desk" | "desk-trip";

export interface ShellFacts {
  /** The window is at least WIDE_MIN wide */
  wide: boolean;
  /** The window is at least DESK_MIN wide */
  deskWide: boolean;
  /** Signed in, profile done and no welcome screen in the way: the app itself is on screen */
  inApp: boolean;
  route: "hub" | "trip" | "join";
  /** The person runs an agency, Home is switched to it, and its setup screen is closed */
  agencyHome: boolean;
  /** On a trip: whether it is one of the agency's own. null while the trips are still loading. */
  agencyTrip: boolean | null;
}

export function shellLayout(f: ShellFacts): ShellLayout {
  if (!f.wide || !f.inApp || f.route === "join") return "column";
  if (f.deskWide && f.agencyHome) {
    if (f.route === "hub") return "desk";
    // While the list loads, a trip opened from the agency's home is taken to be the agency's: no flash of the other layout
    if (f.agencyTrip !== false) return "desk-trip";
  }
  return f.route === "trip" ? "trip" : "column";
}

/* ---------- The departures table ---------- */

export type DeparturePhase = "live" | "upcoming" | "done";

export interface DeparturePay {
  /** Received so far, in hundredths of `currency` */
  received: number;
  /** Still to come in, added up person by person: what one paid too much never covers what another owes */
  due: number;
  /** Came in beyond someone's own price: to give back */
  over: number;
  /** Everything the travellers on the trip are to pay */
  total: number;
  /** Travellers with a price, also one of 0 */
  people: number;
  currency: CurrencyCode;
  /** Travellers who still owe after the due date */
  overdue: number;
}

export interface DepartureAttention {
  key: string;
  kind: DoToday["kind"] | "empty";
  text: string;
  urgent: boolean;
}

export interface DepartureRow {
  id: string;
  name: string;
  phase: DeparturePhase;
  /** Where the trip stands: "Day 2 of 5", "Tomorrow", "In 9 days", "Finished" */
  status: string;
  startISO: string;
  endISO: string;
  days: number;
  /** Travellers who have joined with the invite, of all travellers on the list */
  joined: number;
  total: number;
  /** null until the agency sets a price for the trip */
  pay: DeparturePay | null;
  /** What needs doing on this trip, most pressing first: the trip's own lines from "Do today" */
  attention: DepartureAttention[];
  /** The tour leaders who have joined, by name */
  leaders: string[];
  /** The same in a few words: "Mahesh Gokhale and Rohini Sathe", "Mahesh Gokhale +2"; null while there is none */
  leader: string | null;
  /** Lower-case text the search box looks in: the trip, its places and its travellers */
  haystack: string;
}

function statusText(trip: Pick<Trip, "startDate" | "days">, now: Date): { phase: DeparturePhase; status: string } {
  const p = tripPhase(trip, now);
  if (p.phase === "live") return { phase: "live", status: `Day ${p.day} of ${trip.days.length}` };
  if (!hasDates(trip)) return { phase: "upcoming", status: "No dates yet" };
  if (p.phase === "upcoming") return { phase: "upcoming", status: p.inDays === 1 ? "Tomorrow" : `In ${p.inDays} days` };
  return { phase: "done", status: "Finished" };
}

/**
 * One row per trip, in the order given. `todo` is the agency's "Do today" list (lib/people.ts doToday),
 * so the table and the phone's home screen can never disagree about what needs attention.
 */
export function departureRows(trips: Trip[], now: Date, todo: Pick<DoToday, "key" | "kind" | "title" | "urgent" | "trip">[] = []): DepartureRow[] {
  const today = toISODate(now);
  return trips.map((trip) => {
    const { phase, status } = statusText(trip, now);
    const { joined, total } = joinedCount(trip);
    const state = trip.pay ? payState(trip, today) : null;
    const attention: DepartureAttention[] = todo.filter((d) => d.trip.id === trip.id).map((d) => ({ key: d.key, kind: d.kind, text: d.title, urgent: d.urgent }));
    // A trip nobody is on yet has nothing else to chase
    if (total === 0 && phase !== "done") attention.push({ key: `${trip.id}:empty`, kind: "empty", text: "No travellers yet", urgent: false });
    const leaders = trip.members.filter((m) => m.userId && trip.agency?.leaders?.includes(m.userId)).map((m) => m.name);
    const places = (trip.destinations ?? []).map((d) => d.name);
    return {
      id: trip.id,
      name: trip.name,
      phase,
      status,
      startISO: trip.startDate,
      endISO: tripEndISO(trip),
      days: trip.days.length,
      joined,
      total,
      pay: trip.pay && state ? payOf(state, trip.pay.currency) : null,
      attention,
      leaders,
      leader: !leaders.length ? null : leaders.length > 2 ? `${leaders[0]} +${leaders.length - 1}` : andList(leaders),
      haystack: [trip.name, ...places, ...travellers(trip).map((m) => m.name)].join("\n").toLowerCase(),
    };
  });
}

function payOf(state: PayState, currency: CurrencyCode): DeparturePay {
  const { price, over } = payTotals(state);
  return { received: state.received, due: state.due, over, total: price, people: state.full.length + state.pending.length + state.overdue.length, currency, overdue: state.overdue.length };
}

/** The words in the "Paid so far" column. `fmt` writes an amount in the trip's currency. */
export function paidText(pay: DeparturePay | null, fmt: (minor: number, currency: CurrencyCode) => string): string {
  if (!pay) return "No price set";
  const back = pay.over > 0 ? `${fmt(pay.over, pay.currency)} to give back` : "";
  if (pay.total === 0) return back || (pay.people ? "Nothing to pay" : "No one to pay yet");
  if (pay.received === 0) return `Nothing of ${fmt(pay.total, pay.currency)}`;
  const so = pay.due === 0 ? "Paid in full" : `${fmt(pay.received - pay.over, pay.currency)} of ${fmt(pay.total, pay.currency)}`;
  return back ? `${so}, ${back}` : so;
}

/** "3 of 8 joined", or what to say when the list is empty */
export function joinedText(row: Pick<DepartureRow, "joined" | "total">): string {
  return row.total === 0 ? "None yet" : `${row.joined} of ${row.total} joined`;
}

/** "3–9 Feb" or "Feb 3 – 9", as the reader's language writes a short range; one day for a day trip. In words for a trip without dates. */
export function shortRange(startISO: string, endISO: string, locale?: string): string {
  if (startISO >= NO_DATES) return "Not picked yet";
  const f = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const start = parseISODate(startISO);
  if (startISO === endISO) return f.format(start);
  const end = parseISODate(endISO);
  return typeof f.formatRange === "function" ? f.formatRange(start, end) : `${f.format(start)} – ${f.format(end)}`;
}

/** Rows whose trip, place or traveller matches every word typed. An empty box shows them all. */
export function filterRows<T extends Pick<DepartureRow, "haystack">>(rows: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((r) => words.every((w) => r.haystack.includes(w)));
}

/** The desk's sections: trips still to run, and trips that are over */
export type DeskSection = "departures" | "finished";

export function sectionOf(phase: DeparturePhase): DeskSection {
  return phase === "done" ? "finished" : "departures";
}

/* ---------- Keyboard ---------- */

/**
 * Where the arrow keys take the highlighted row in a list of `count` rows, or null when `key` isn't
 * one of the table's keys. Up and Down stop at the ends (no wrap, so holding a key can't loop).
 */
export function nextRowIndex(key: string, index: number, count: number, page = 8): number | null {
  if (count <= 0) return null;
  const at = Math.min(Math.max(index, 0), count - 1);
  const clamp = (n: number) => Math.min(Math.max(n, 0), count - 1);
  switch (key) {
    case "ArrowDown":
      return clamp(at + 1);
    case "ArrowUp":
      return clamp(at - 1);
    case "PageDown":
      return clamp(at + page);
    case "PageUp":
      return clamp(at - page);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/**
 * Single-key shortcuts on the desk: "/" goes to the search box, "n" starts a new client trip. Never while
 * someone is typing, holding a modifier, or has a dialog open.
 */
export function deskShortcut(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }, state: { typing: boolean; dialogOpen: boolean }): "search" | "new" | null {
  if (state.typing || state.dialogOpen || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === "/") return "search";
  if (e.key === "n" || e.key === "N") return "new";
  return null;
}

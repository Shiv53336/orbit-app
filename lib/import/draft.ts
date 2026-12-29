import { MAX_TRIP_DAYS, addDays, fmtMonthDay, parseISODate, toISODate } from "../dates";
import type { ChipTone } from "../types";

/**
 * The plan read out of a PDF or pasted text, before it touches a trip.
 * Both readers (Gemini and the offline rules in parse.ts) produce this shape,
 * and normalizeDraft() is the single gate everything passes through.
 */

export const TRANSPORT_MODES = ["flight", "train", "bus", "car", "cab", "boat", "walk", "stop"] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];

export const MODE_META: Record<TransportMode, { icon: string; label: string; tone: ChipTone }> = {
  flight: { icon: "✈️", label: "Flight", tone: "indigo" },
  train: { icon: "🚆", label: "Train", tone: "indigo" },
  bus: { icon: "🚌", label: "Bus", tone: "amber" },
  car: { icon: "🚗", label: "Car", tone: "slate" },
  cab: { icon: "🚕", label: "Cab", tone: "slate" },
  boat: { icon: "🚤", label: "Boat", tone: "emerald" },
  walk: { icon: "🥾", label: "Walk", tone: "emerald" },
  stop: { icon: "📍", label: "Stop", tone: "slate" },
};

export interface DraftStop {
  /** 24h "HH:mm" */
  time: string;
  /** The source gave no clock time (or only "evening") — flagged in review */
  estimated: boolean;
  /**
   * The source gave no time at all for this stop, and the reader did not make one up.
   * `time` then only keeps the stop's place in the day (the trip sorts stops by time): it is the
   * time of the stop above it, or the start of the day. Review shows "No time" until one is set.
   */
  noTime?: boolean;
  place: string;
  note: string;
  mode: TransportMode;
  /** What to search on the map to pin it ("Kashi Vishwanath Temple, Varanasi"), always in English */
  mapQuery: string;
  /** English place / note when the source is in another language ("" otherwise) */
  placeEn?: string;
  noteEn?: string;
  /** The plan's own words for when, where it gives no clock time: "Morning (slot)", "Evening" */
  said?: string;
  /** "HH:mm" the plan says the visit ends */
  until?: string;
  /** "HH:mm" the place shuts, from the hours the plan gives */
  closesAt?: string;
  /** The drive that starts here, as the plan gives it: to which place, and how many stops further on that is (facts.ts) */
  drive?: { km: number; minutes: number; to: string; over: number };
}

/** A line of the plan's table of drives: "Hyderabad, Srisailam, 210, 4 h 50 min" */
export interface PlanLeg {
  from: string;
  to: string;
  km: number;
  minutes: number;
  /** The plan says it is driven */
  drive?: boolean;
}

/** A line of the plan's table of places: its hours, and tickets or rules */
export interface PlanPlace {
  name: string;
  hours: string;
  info: string;
}

export interface DraftDay {
  /** Day number in the source ("Day 3"); kept so a pasted Day 3–4 lands on Day 3–4 */
  day: number;
  /** "YYYY-MM-DD" when the source gives one */
  date: string | null;
  title: string;
  stay: string;
  /** English title / stay when the source is in another language ("" otherwise) */
  titleEn?: string;
  stayEn?: string;
  /** What the plan says about that night: which hotel, book ahead, parking */
  stayNote?: string;
  /** The plan's warnings for the whole day ("The forest road is closed at night") */
  notes?: string[];
  /** What the plan says to do when the group leaves late */
  late?: string;
  /** The plan's tables for the day, until facts.ts has put them on the stops */
  legs?: PlanLeg[];
  places?: PlanPlace[];
  stops: DraftStop[];
}

export interface ImportDraft {
  title: string;
  /** The source's language when it isn't English ("Marathi"); empty or missing otherwise */
  language?: string;
  days: DraftDay[];
  /** Days at the end of the plan that did not fit in a trip (LIMITS.days) and were dropped; missing when all fit */
  daysLeftOut?: number;
  /** The plan's "Book in advance" and "Carry with you" lists, a line each */
  bookings?: string[];
  carry?: string[];
  /** Lines of the plan that went nowhere, as they stand in it */
  unused?: string[];
}

/** `title` is the plan's own name; a day's title (`dayTitle`) is kept in full, so it gets more room. */
export const LIMITS = { days: MAX_TRIP_DAYS, stopsPerDay: 60, place: 80, note: 600, title: 60, dayTitle: 120, stay: 60, stayNote: 500, said: 40, dayNote: 700, dayNotes: 12, late: 3000, list: 40, line: 240, mapQuery: 120 };

/** Where a day starts when nothing in it has a time: the same 09:00 a new stop on an empty day gets. */
export const DAY_START = "09:00";

/** "07:15", "7:15 AM", "7.15pm", "0715 hrs", "19:30", "7 AM", "14h30", "14h", "12 noon", "midnight" → "HH:mm", else null. */
export function parseClock(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (/^(?:12\s*)?(?:noon|midday)$/.test(s)) return "12:00";
  if (/^(?:12\s*)?midnight$/.test(s)) return "00:00";
  let m = s.match(/^(\d{1,2})(?:[:.]|\s?h\s?)(\d{2})(?::\d{2})?\s*(a\.?m\.?|p\.?m\.?)?(?:\s*(?:hrs?|hours|h))?$/);
  let h: number;
  let min: number;
  let mer: string | undefined;
  if (m) {
    h = +m[1];
    min = +m[2];
    mer = m[3];
  } else if ((m = s.match(/^(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)$/))) {
    h = +m[1];
    min = 0;
    mer = m[2];
  } else if ((m = s.match(/^([01]\d|2[0-3])([0-5]\d)\s*(?:hrs?|hours|h)?$/))) {
    h = +m[1];
    min = +m[2];
  } else if ((m = s.match(/^(\d{1,2})\s?h$/))) {
    h = +m[1];
    min = 0;
  } else return null;
  if (mer) {
    if (h < 1 || h > 12) return null;
    const pm = mer.startsWith("p");
    h = (h % 12) + (pm ? 12 : 0);
  }
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function minutesOfClock(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function clockOf(minutes: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Cut at a word, with "…" to show it, and no bracket left open. */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const at = text.lastIndexOf(" ", max - 1);
  let cut = text.slice(0, at > max * 0.5 ? at : max - 1);
  if ((cut.match(/\(/g) ?? []).length > (cut.match(/\)/g) ?? []).length && cut.lastIndexOf("(") > max * 0.3) cut = cut.slice(0, cut.lastIndexOf("("));
  return `${cut.replace(/[\s,;:–—(-]+$/u, "")}…`;
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? shorten(v.replace(/\s+/g, " ").trim(), max) : "";
}

/** Words told line by line: each line tidied, the lines kept apart */
const lines = (v: unknown, max: number): string => (typeof v === "string" ? v.split(/\n+/).map((l) => str(l, max)).filter(Boolean).join("\n").slice(0, max).trimEnd() : "");
const list = (v: unknown, max: number, each: number): string[] => (Array.isArray(v) ? v.map((x) => str(x, each)).filter(Boolean).slice(0, max) : []);
const num = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 10) / 10 : null);

/** The day's own facts beside its stops; nothing for the ones the plan doesn't have. */
function dayFacts(d: Record<string, unknown>): Pick<DraftDay, "stayNote" | "notes" | "late" | "legs" | "places"> {
  const stayNote = str(d.stayNote, LIMITS.stayNote);
  const late = lines(d.late, LIMITS.late);
  const notes = list(d.notes, LIMITS.dayNotes, LIMITS.dayNote);
  const rows = (v: unknown) => (Array.isArray(v) ? v.slice(0, 40).filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
  const legs = rows(d.legs).flatMap((l) => {
    const [km, minutes] = [num(l.km, 20_000), num(l.minutes, 6000)];
    const to = str(l.to, LIMITS.place);
    return to && km ? [{ from: str(l.from, LIMITS.place), to, km, minutes: minutes ?? 0, ...(l.drive === true ? { drive: true } : {}) }] : [];
  });
  const places = rows(d.places).flatMap((x) => {
    const row = { name: str(x.name, LIMITS.place), hours: str(x.hours, 200), info: str(x.info, 300) };
    return row.name && (row.hours || row.info) ? [row] : [];
  });
  return { ...(stayNote ? { stayNote } : {}), ...(notes.length ? { notes } : {}), ...(late ? { late } : {}), ...(legs.length ? { legs } : {}), ...(places.length ? { places } : {}) };
}

function isoDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? v : null;
}

/** A stop's own facts: what the plan says of its time, when the visit ends and when the place shuts. */
function stopFacts(s: Record<string, unknown>, time: string, guessed: boolean): Pick<DraftStop, "said" | "until" | "closesAt" | "drive"> {
  const said = guessed ? str(s.said, LIMITS.said) : "";
  const clock = (v: unknown) => (typeof v === "string" ? parseClock(v) : null);
  const until = guessed ? null : clock(s.until);
  const closesAt = clock(s.closesAt);
  const d = s.drive && typeof s.drive === "object" ? (s.drive as Record<string, unknown>) : null;
  const km = d && num(d.km, 20_000);
  const drive = d && km && typeof d.over === "number" && d.over >= 1 ? { km, minutes: num(d.minutes, 6000) ?? 0, to: str(d.to, LIMITS.place), over: Math.round(d.over) } : null;
  return { ...(said ? { said } : {}), ...(until && minutesOfClock(until) > minutesOfClock(time) ? { until } : {}), ...(closesAt && closesAt !== time ? { closesAt } : {}), ...(drive ? { drive } : {}) };
}

/**
 * Cleans whatever a reader returned (model JSON is untrusted): trims and caps text,
 * fixes clock times (a missing one becomes an estimate an hour after the previous stop),
 * sorts each day, drops empty days and keeps day numbers increasing. A plan longer than a trip can be
 * keeps its first LIMITS.days days and says how many it left out (`daysLeftOut`).
 */
export function normalizeDraft(raw: unknown): ImportDraft {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawDays = Array.isArray(r.days) ? r.days.slice(0, LIMITS.days) : [];
  // What did not fit, counted once: a draft cleaned on the server arrives already cut, with its own count
  const before = typeof r.daysLeftOut === "number" && Number.isInteger(r.daysLeftOut) && r.daysLeftOut > 0 ? Math.min(r.daysLeftOut, 999) : 0;
  const leftOut = before + (Array.isArray(r.days) ? Math.max(0, r.days.length - LIMITS.days) : 0);
  const days: DraftDay[] = [];
  let lastDay = 0;
  // Stops a day listed after midnight (pastMidnight), waiting for the day they really fall on
  let carry: { day: number; date: string | null; stops: DraftStop[] } | null = null;
  const settle = (into?: { day: number; stops: DraftStop[] }) => {
    if (!carry) return;
    const c = carry;
    carry = null;
    if (into && into.day === c.day) return void into.stops.unshift(...c.stops);
    // The plan has no such day: they get one of their own, or stay at the end of the last day when the trip is full
    if (c.day <= MAX_TRIP_DAYS && days.length < LIMITS.days) return void days.push({ day: c.day, date: c.date, title: "", stay: "", stops: c.stops });
    const last = days[days.length - 1];
    c.stops.forEach((s, i) => last.stops.push({ ...s, note: shorten(`Next day ${s.time}. ${s.note}`.trim(), LIMITS.note), time: clockOf(LAST_MINUTE - 5 * (c.stops.length - 1 - i)), estimated: true }));
  };
  for (const rd of rawDays) {
    if (!rd || typeof rd !== "object") continue;
    const d = rd as Record<string, unknown>;
    const stops: DraftStop[] = [];
    let prev: number | null = null;
    for (const rs of Array.isArray(d.stops) ? d.stops.slice(0, LIMITS.stopsPerDay) : []) {
      if (!rs || typeof rs !== "object") continue;
      const s = rs as Record<string, unknown>;
      const [place, note] = fitPlace(str(s.place, 400), str(s.note, LIMITS.note));
      if (!place) continue;
      const [placeEn, noteEn] = fitPlace(str(s.placeEn, 400), str(s.noteEn, LIMITS.note));
      const clock = typeof s.time === "string" ? parseClock(s.time) : null;
      const noTime = s.noTime === true;
      // A stop with no time keeps the slot of the stop above it; it never pushes the next estimate on
      const time = clock ?? (noTime ? (prev === null ? DAY_START : clockOf(prev)) : clockOf(prev === null ? 9 * 60 : prev + 60));
      prev = minutesOfClock(time);
      const mode = TRANSPORT_MODES.includes(s.mode as TransportMode) ? (s.mode as TransportMode) : "stop";
      stops.push({ time, estimated: !clock || noTime || s.estimated === true, ...(noTime ? { noTime } : {}), place, note, mode, mapQuery: str(s.mapQuery, LIMITS.mapQuery) || placeEn || place, ...(placeEn ? { placeEn, noteEn } : {}), ...stopFacts(s, time, !clock || noTime || s.estimated === true) });
    }
    const title = fitTitle(str(d.title, 400));
    const stay = str(d.stay, LIMITS.stay);
    const titleEn = fitTitle(str(d.titleEn, 400));
    const stayEn = str(d.stayEn, LIMITS.stay);
    const facts = dayFacts(d);
    if (!stops.length && !title && !stay && !Object.keys(facts).length) continue;
    const n = typeof d.day === "number" && Number.isInteger(d.day) && d.day > lastDay && d.day <= MAX_TRIP_DAYS ? d.day : lastDay + 1;
    // A day ends at midnight in a trip. What this one lists after midnight (dinner 18:00, flight 23:30, arrival
    // 01:15) belongs to the next day; sorted by clock time it came out first, before the dinner.
    const late = stops.splice(pastMidnight(stops));
    // "Midnight: rest" as the day's last line is how the day ends, not a stop on the next one
    if (late.length === 1 && late[0].time === "00:00") stops.push({ ...late.pop()!, time: clockOf(LAST_MINUTE) });
    settle({ day: n, stops });
    const date = isoDate(d.date);
    if (late.length) carry = { day: n + 1, date: date ? toISODate(addDays(parseISODate(date), 1)) : null, stops: late };
    lastDay = n;
    stops.sort((a, b) => minutesOfClock(a.time) - minutesOfClock(b.time));
    days.push({ day: n, date, title, stay, ...(titleEn ? { titleEn } : {}), ...(stayEn ? { stayEn } : {}), ...facts, stops });
  }
  settle();
  const language = str(r.language, 30);
  const translated = days.some((d) => d.titleEn || d.stops.some((s) => s.placeEn));
  const lang = translated && !/^english$/i.test(language) ? language || "Original" : "";
  const [bookings, packing] = [list(r.bookings, LIMITS.list, LIMITS.line), list(r.carry, LIMITS.list, LIMITS.line)];
  const cut = rawDays.reduce((n: string[], d) => {
    const all = (d as { stops?: unknown } | null)?.stops;
    return Array.isArray(all) ? [...n, ...all.slice(LIMITS.stopsPerDay).map((x) => str((x as { place?: unknown } | null)?.place, LIMITS.line))] : n;
  }, []);
  const unused = [...list(r.unused, 200, LIMITS.line), ...cut.filter(Boolean)];
  return { title: str(r.title, LIMITS.title), ...(lang ? { language: lang } : {}), days, ...(leftOut ? { daysLeftOut: leftOut } : {}), ...(bookings.length ? { bookings } : {}), ...(packing.length ? { carry: packing } : {}), ...(unused.length ? { unused } : {}) };
}

const LAST_MINUTE = 23 * 60 + 59;
const EVENING = 18 * 60;
const SMALL_HOURS = 6 * 60;

/**
 * Where a day's stops, in the order the plan lists them, cross midnight: the first stop with a clock time of
 * its own in the small hours that comes after one in the evening. Everything from there on is the next day.
 * Returns the number of stops when the day doesn't cross.
 */
function pastMidnight(stops: DraftStop[]): number {
  let latest = -1;
  for (let i = 0; i < stops.length; i++) {
    if (stops[i].estimated) continue;
    const at = minutesOfClock(stops[i].time);
    if (at < SMALL_HOURS && latest >= EVENING) return i;
    latest = Math.max(latest, at);
  }
  return stops.length;
}

/** A day's title is kept whole; only a paragraph-long one is cut, at a word, with "…". */
function fitTitle(title: string): string {
  return shorten(title, LIMITS.dayTitle);
}

/** A long place name keeps its first words; the rest moves to the front of the note. */
function fitPlace(place: string, note: string): [string, string] {
  if (place.length <= LIMITS.place) return [place, note];
  const cut = place.lastIndexOf(" ", LIMITS.place - 1);
  const head = place.slice(0, cut > 30 ? cut : LIMITS.place - 1);
  return [head.trim(), shorten([place.slice(head.length).trim(), note].filter(Boolean).join(" • "), LIMITS.note)];
}

/** `estimated`: stops whose time is a guess. `noTime`: stops the plan gave no time for, left without one. */
/** A reply that reads as a plan: at least one stop. An empty one doesn't count as an import. */
export function hasStops(draft: Pick<ImportDraft, "days"> | null | undefined): boolean {
  return !!draft?.days?.some((d) => d.stops?.length > 0);
}

export function draftStats(draft: ImportDraft): { days: number; stops: number; legs: number; estimated: number; noTime: number } {
  const all = draft.days.flatMap((d) => d.stops);
  return { days: draft.days.length, stops: all.length, legs: all.filter((s) => s.mode !== "stop").length, estimated: all.filter((s) => s.estimated && !s.noTime).length, noTime: all.filter((s) => s.noTime).length };
}

/** A name for a trip made from a plan: the plan's own title, else its first day's route, else when it starts ("Dec 18 trip"). */
export function nameForPlan(draft: ImportDraft, startISO: string): string {
  const day = draft.days.map((d) => (d.titleEn || d.title).trim()).find((t) => t && !/^day\s*\d+$/i.test(t));
  return shorten(draft.title.trim() || day || `${fmtMonthDay(parseISODate(startISO))} trip`, LIMITS.title);
}

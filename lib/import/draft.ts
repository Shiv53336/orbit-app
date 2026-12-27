import { fmtMonthDay, parseISODate } from "../dates";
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
  place: string;
  note: string;
  mode: TransportMode;
  /** What to search on the map to pin it ("Kashi Vishwanath Temple, Varanasi"), always in English */
  mapQuery: string;
  /** English place / note when the source is in another language ("" otherwise) */
  placeEn?: string;
  noteEn?: string;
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
  stops: DraftStop[];
}

export interface ImportDraft {
  title: string;
  /** The source's language when it isn't English ("Marathi"); empty or missing otherwise */
  language?: string;
  days: DraftDay[];
}

export const LIMITS = { days: 30, stopsPerDay: 25, place: 80, note: 140, title: 60, stay: 60, mapQuery: 120 };

/** "07:15", "7:15 AM", "7.15pm", "0715 hrs", "19:30", "7 AM" → "HH:mm", else null. */
export function parseClock(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ");
  let m = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(a\.?m\.?|p\.?m\.?)?(?:\s*(?:hrs?|hours|h))?$/);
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

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "";
}

function isoDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? v : null;
}

/**
 * Cleans whatever a reader returned (model JSON is untrusted): trims and caps text,
 * fixes clock times (a missing one becomes an estimate an hour after the previous stop),
 * sorts each day, drops empty days and keeps day numbers increasing.
 */
export function normalizeDraft(raw: unknown): ImportDraft {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawDays = Array.isArray(r.days) ? r.days.slice(0, LIMITS.days) : [];
  const days: DraftDay[] = [];
  let lastDay = 0;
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
      const time = clock ?? clockOf(prev === null ? 9 * 60 : prev + 60);
      prev = minutesOfClock(time);
      const mode = TRANSPORT_MODES.includes(s.mode as TransportMode) ? (s.mode as TransportMode) : "stop";
      stops.push({ time, estimated: !clock || s.estimated === true, place, note, mode, mapQuery: str(s.mapQuery, LIMITS.mapQuery) || placeEn || place, ...(placeEn ? { placeEn, noteEn } : {}) });
    }
    const title = str(d.title, LIMITS.title);
    const stay = str(d.stay, LIMITS.stay);
    const titleEn = str(d.titleEn, LIMITS.title);
    const stayEn = str(d.stayEn, LIMITS.stay);
    if (!stops.length && !title && !stay) continue;
    const n = typeof d.day === "number" && Number.isInteger(d.day) && d.day > lastDay && d.day <= 60 ? d.day : lastDay + 1;
    lastDay = n;
    stops.sort((a, b) => minutesOfClock(a.time) - minutesOfClock(b.time));
    days.push({ day: n, date: isoDate(d.date), title, stay, ...(titleEn ? { titleEn } : {}), ...(stayEn ? { stayEn } : {}), stops });
  }
  const language = str(r.language, 30);
  const translated = days.some((d) => d.titleEn || d.stops.some((s) => s.placeEn));
  const lang = translated && !/^english$/i.test(language) ? language || "Original" : "";
  return { title: str(r.title, LIMITS.title), ...(lang ? { language: lang } : {}), days };
}

/** A long place name keeps its first words; the rest moves to the front of the note. */
function fitPlace(place: string, note: string): [string, string] {
  if (place.length <= LIMITS.place) return [place, note];
  const cut = place.lastIndexOf(" ", LIMITS.place - 1);
  const head = place.slice(0, cut > 30 ? cut : LIMITS.place - 1);
  return [head.trim(), [place.slice(head.length).trim(), note].filter(Boolean).join(" • ").slice(0, LIMITS.note)];
}

export function draftStats(draft: ImportDraft): { days: number; stops: number; legs: number; estimated: number } {
  const all = draft.days.flatMap((d) => d.stops);
  return { days: draft.days.length, stops: all.length, legs: all.filter((s) => s.mode !== "stop").length, estimated: all.filter((s) => s.estimated).length };
}

/** A name for a trip made from a plan: the plan's own title, else its first day's route, else when it starts ("Dec 18 trip"). */
export function nameForPlan(draft: ImportDraft, startISO: string): string {
  const day = draft.days.map((d) => (d.titleEn || d.title).trim()).find((t) => t && !/^day\s*\d+$/i.test(t));
  return (draft.title.trim() || day || `${fmtMonthDay(parseISODate(startISO))} trip`).slice(0, LIMITS.title);
}

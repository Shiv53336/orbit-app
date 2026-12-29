import { MAX_TRIP_DAYS } from "../dates";
import type { Day, LatLng, Trip } from "../types";
import { planImport, sameStop, type ImportPlan } from "./apply";
import { minutesOfClock, parseClock, type ImportDraft } from "./draft";

/** What "Check the plan" shows about the stops that were read, before anything is saved. No screens here. */

const FILLER = new Set(["the", "and", "with", "from", "into", "visit", "tour", "trip", "for", "day"]);
/** Chinese, Japanese and Korean write a whole name in two letters: "故宫" */
const HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const words = (s: string): string[] => (s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => (w.length > 2 || HAN.test(w)) && !FILLER.has(w));

/** Every clock time a line gives, as "HH:mm": "11 am", "11.45", "0715 hrs". */
function clocks(line: string): string[] {
  const found = line.match(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\b\.?)|\b\d{1,2}[:.]\d{2}\b|\b\d{4}\s*(?:hrs?|hours)\b/gi) ?? [];
  return found.map((t) => parseClock(t.replace(/\.$/, ""))).filter((t): t is string => !!t);
}

export interface ReadStop {
  key: string;
  time: string;
  place: string;
  placeEn?: string;
  /** The time is not from the plan, so a line with that time says nothing */
  guessed?: boolean;
}

/**
 * Which line of the pasted plan (or of a PDF's text) each stop came from: for every line, the key of its stop, or
 * null. A line and a stop belong together when they share most of the place's words, or its time and some of them.
 * Stops are taken in order, so of two lines that fit equally well the next one down is meant. A reader may word a
 * place its own way: a stop that fits no line is left out rather than guessed.
 */
export function matchLines(lines: string[], stops: ReadStop[]): (string | null)[] {
  const out: (string | null)[] = lines.map(() => null);
  const info = lines.map((l) => ({ words: new Set(words(l)), clocks: clocks(l) }));
  let last = -1;
  for (const s of stops) {
    const names = [words(s.place), words(s.placeEn ?? "")].filter((w) => w.length);
    if (!names.length) continue;
    let best = -1;
    let top = 0;
    info.forEach((l, i) => {
      if (out[i]) return;
      const share = Math.max(...names.map((n) => n.filter((w) => l.words.has(w)).length / n.length));
      const timed = !s.guessed && l.clocks.some((c) => c === s.time || Math.abs(minutesOfClock(c) - minutesOfClock(s.time)) === 720);
      const score = share + (timed && share > 0 ? 0.5 : 0);
      if (score < 0.6) return;
      // The first good line after the last one that was used, else the best one anywhere
      const better = score > top + 0.001 || (Math.abs(score - top) <= 0.001 && best <= last && i > last);
      if (better) [best, top] = [i, score];
    });
    if (best < 0) continue;
    out[best] = s.key;
    last = best;
  }
  return out;
}

/** A line that names a day ("Day 2", "Tue 29 Dec", "29/12"): it is set apart from the stops under it. */
export const isDayLine = (line: string): boolean =>
  /^[^\p{L}\p{N}]*(?:day\s*\d|(?:mon|tue|wed|thu|fri|sat|sun)(?:[a-z]*day)?\b|\d{1,2}(?:st|nd|rd|th)?\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b)/iu.test(line);

export interface ReviewItem {
  key: string;
  /** The trip's day it goes on */
  day: number;
  time: string;
  place: string;
  placeEn?: string;
  coords: LatLng | null;
  town?: string;
}

/**
 * The stops that are on their day already, or are in this plan twice: applyImport (apply.ts) will skip exactly
 * these, so they are not counted in "Add 5 stops". Each stop that was there answers for one of the new ones only.
 */
export function alreadyThere(days: Pick<Day, "stops">[], items: ReviewItem[]): Set<string> {
  const out = new Set<string>();
  const matched = new Set<string>();
  const added: ReviewItem[] = [];
  const same = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() === b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (const s of items) {
    const old = days[s.day - 1]?.stops.find((x) => !matched.has(x.id) && sameStop(x, s));
    if (old) matched.add(old.id);
    if (old || added.some((x) => x.day === s.day && x.time === s.time && same(x.place, s.place))) out.add(s.key);
    else added.push(s);
  }
  return out;
}

export interface CheckedStop {
  key: string;
  /** Its day in the plan that was read (index into draft.days) */
  dayIdx: number;
  /** Moved by hand to this day of the trip */
  onDay?: number;
  included: boolean;
  time: string;
  place: string;
  placeEn?: string;
  coords: LatLng | null;
  /** Only this town was found: the pin stands on it */
  town?: string;
}

/** The trip's day a stop goes on */
export const dayOf = (s: Pick<CheckedStop, "onDay" | "dayIdx">, plan: ImportPlan): number => s.onDay ?? plan.targets[s.dayIdx];

/**
 * What a plan comes to with everything set as it is on "Check the plan": the days it needs, the stops that go in and
 * the ones that are there already. A stop needs a name to go in. A stop moved by hand keeps its day: when the trip is
 * shorter (the plan's own dates were switched off after the move), the trip gets that day, and the page says so.
 */
export function checkPlan<T extends CheckedStop>(trip: Pick<Trip, "startDate" | "days">, draft: ImportDraft, stops: T[], moveStart: boolean): { plan: ImportPlan; ticked: T[]; there: Set<string>; count: number } {
  const read = planImport(trip, draft, moveStart);
  const ticked = stops.filter((s) => s.included && s.place.trim());
  const last = Math.max(trip.days.length + read.extraDays, ...ticked.map((s) => Math.min(dayOf(s, read), MAX_TRIP_DAYS)));
  const plan = { ...read, extraDays: last - trip.days.length };
  const there = alreadyThere(
    trip.days,
    ticked.map((s) => ({ key: s.key, day: dayOf(s, plan), time: s.time, place: s.place, placeEn: s.placeEn, coords: s.coords, town: s.town })),
  );
  return { plan, ticked, there, count: ticked.length - there.size };
}

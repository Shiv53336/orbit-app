import type { Day, LatLng } from "../types";
import { sameStop } from "./apply";
import { minutesOfClock, parseClock } from "./draft";

/** What "Check the plan" shows about the stops that were read, before anything is saved. No screens here. */

const FILLER = new Set(["the", "and", "with", "from", "into", "visit", "tour", "trip", "for", "day"]);
const words = (s: string): string[] => (s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !FILLER.has(w));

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

import { clockOf, minutesOfClock } from "./draft";

/** Opening hours as plans write them: "4:30 AM – 3:30 PM; 6 PM – 9 PM", "8:30–10, 10:30–11:10, 11:45–12", "~5 AM – ~9 PM (closed 1–2 PM)". */

export interface OpenRange {
  /** Minutes of the day */
  from: number;
  to: number;
}

const DAY = 24 * 60;
const RANGE = /~?(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|–|—|to|till|until)\s*~?(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|noon|midnight)?(?![\d₹%])/gi;

/** The times a place is open, in order. Brackets say something else about the place ("closed 1–2 PM"), so they don't count. */
export function openRanges(text: string): OpenRange[] {
  const out: OpenRange[] = [];
  let after = 0;
  for (const m of text.replace(/\([^)]*\)/g, " ").matchAll(RANGE)) {
    const [, h1, m1, a1, h2, m2, a2] = m;
    if (+h1 > 24 || +h2 > 24 || (!a1 && !a2 && !m1 && !m2 && !out.length)) continue;
    const at = (h: string, min: string | undefined, mer: string | undefined) => {
      const base = (+h % 12) * 60 + +(min ?? 0);
      if (!mer) return +h > 12 ? +h * 60 + +(min ?? 0) : null;
      return /^(?:p|noon)/i.test(mer) ? base + DAY / 2 : base;
    };
    let from = at(h1, m1, a1);
    let to = at(h2, m2, a2);
    // The one that says AM or PM speaks for the other; after that, hours only go forward through the day
    if (from === null) {
      const am = (+h1 % 12) * 60 + +(m1 ?? 0);
      const pick = to !== null ? [am + DAY / 2, am].find((x) => x < to! && x >= after) : [am, am + DAY / 2].find((x) => x >= after);
      from = pick ?? am;
    }
    if (to === null) {
      const am = (+h2 % 12) * 60 + +(m2 ?? 0);
      to = [am, am + DAY / 2].find((x) => x > from!) ?? am + DAY;
    }
    // "11:45–12 AM" means noon; a real midnight is the end of the day
    if (to <= from) to = from < DAY / 2 && to === 0 ? DAY / 2 : to + DAY;
    if (to > DAY + 6 * 60) continue;
    out.push({ from, to });
    after = Math.min(to, DAY);
  }
  return out.sort((a, b) => a.from - b.from);
}

/** A pause this short is the group between two slots, not the place shutting on people */
const PAUSE = 60;

/** When a place shuts for somebody who is there at `time`: the end of the hours that hold it, or of the next ones. */
export function closingAt(text: string, time: string): string | null {
  const joined: OpenRange[] = [];
  for (const r of openRanges(text)) {
    const last = joined[joined.length - 1];
    if (last && r.from - last.to <= PAUSE) last.to = Math.max(last.to, r.to);
    else joined.push({ ...r });
  }
  const at = minutesOfClock(time);
  const now = joined.find((r) => at < r.to);
  // Open when they come, or within the hour: later than that, the plan has something else in mind
  if (!now || now.from - at > PAUSE) return null;
  return now.to >= DAY ? "23:59" : clockOf(now.to);
}

/** "(until 9 PM)", "closes at 12:30 PM" in a stop's own words */
export function saidClosing(text: string, time: string): string | null {
  const m = text.match(/\b(?:until|till|closes?(?: at)?|last (?:entry|ferry|boat)(?: at| is at)?)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m|p\.?m)\b/i);
  if (!m) return null;
  const min = ((+m[1] % 12) + (/^p/i.test(m[3]) ? 12 : 0)) * 60 + +(m[2] ?? 0);
  return min > minutesOfClock(time) ? clockOf(min) : null;
}

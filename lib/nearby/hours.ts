import { fmtMinutes } from "../dates";

/**
 * Opening hours as OpenStreetMap writes them (the opening_hours tag), read into plain words.
 * Only the common forms are understood:
 *
 *   24/7
 *   09:00-18:00                         every day
 *   Mo-Sa 10:00-20:00                   a run of days
 *   Mo,We,Fr 09:00-13:00,14:00-18:00    listed days, two sessions
 *   Mo-Fr 09:00-17:00; Sa 09:00-13:00; Su off     (a comma before a day works like the semicolon)
 *   18:00-02:00                         past midnight
 *   sunrise-sunset
 *   ...; PH off                         public holidays (noted, not worked out)
 *
 * Anything else (months, week numbers, "by appointment", open-ended "09:00+") reads as unknown.
 * The parser never guesses: one piece it does not understand makes the whole value unknown.
 */

/** Minutes from midnight; an end past 1440 runs into the next morning */
export type Session = [number, number];

export interface Hours {
  /** Open all day, every day */
  always?: true;
  /** Monday first: each day's sessions, [] for closed. Missing with `always` or `daylight`. */
  week?: Session[][];
  /** "sunrise-sunset" every day */
  daylight?: true;
  /** The value says public holidays differ */
  holidays?: true;
}

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIME = /^(\d{1,2}):(\d{2})$/;

function minutes(s: string): number | null {
  const m = TIME.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 24 && min < 60 && (h < 24 || min === 0) ? h * 60 + min : null;
}

function sessions(s: string): Session[] | null {
  const out: Session[] = [];
  for (const part of s.split(",")) {
    const [a, b, extra] = part.trim().split("-");
    if (extra !== undefined || b === undefined) return null;
    const from = minutes(a.trim());
    let to = minutes(b.trim());
    if (from === null || to === null) return null;
    if (to <= from) to += 1440;
    out.push([from, to]);
  }
  return out.length ? out : null;
}

/** "Mo-Fr", "Mo,We,Fr", "Sa-Mo", "Mo-Fr,Su": indexes 0 to 6; null when it is not a plain day list */
function days(s: string): number[] | null {
  const out = new Set<number>();
  for (const part of s.split(",")) {
    const [a, b, extra] = part.trim().split("-");
    if (extra !== undefined) return null;
    const from = DAYS.indexOf(a);
    const to = b === undefined ? from : DAYS.indexOf(b);
    if (from < 0 || to < 0) return null;
    for (let i = from; ; i = (i + 1) % 7) {
      out.add(i);
      if (i === to) break;
    }
  }
  return [...out];
}

/** The tag read into days and sessions; null when any part of it is not one of the forms above */
export function parseHours(raw: string | undefined | null): Hours | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  // "24/7; PH off" is open day and night too, but for the holidays
  const always = /^24\/7\s*(?:[;,]\s*PH\b.*)?$/i.exec(text);
  if (always) return /PH/i.test(text) ? { always: true, holidays: true } : { always: true };
  const week: (Session[] | undefined)[] = Array.from({ length: 7 }, () => undefined);
  let holidays = false;
  let daylight = false;
  let any = false;
  // "Mo-Fr 09:00-17:00, Sa 09:00-13:00": a comma between a time and a day starts a new rule
  for (const rule of text.replace(/(?<=\d)\s*,\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)\b)/g, ";").split(";")) {
    const r = rule.trim();
    if (!r) continue;
    if (/^PH\s+(off|closed)$/i.test(r) || /^PH\s+[\d:,\-\s]+$/.test(r)) {
      holidays = true;
      continue;
    }
    if (/^sunrise\s*-\s*sunset$/i.test(r)) {
      daylight = true;
      continue;
    }
    // "<days> <times>" or "<times>" or "<days> off"
    const m = /^([A-Za-z][A-Za-z,\-\s]*?)?\s*((?:\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*,?\s*)+|off|closed)$/.exec(r);
    if (!m) return null;
    let which: number[] | null = [0, 1, 2, 3, 4, 5, 6];
    if (m[1]) {
      let list = m[1].replace(/\s+/g, "");
      if (/(^|,)PH$/.test(list)) {
        holidays = true;
        list = list.replace(/,?PH$/, "");
      }
      which = list ? days(list) : [];
    }
    if (!which) return null;
    const closed = /^(off|closed)$/.test(m[2]);
    const times = closed ? [] : sessions(m[2].replace(/\s+/g, ""));
    if (!times) return null;
    // A later rule replaces an earlier one for the same day, as the tag's own rules say
    for (const d of which) week[d] = times;
    any = any || which.length > 0;
  }
  if (daylight && !any) return holidays ? { daylight: true, holidays: true } : { daylight: true };
  if (!any || daylight) return null;
  const out: Hours = { week: week.map((d) => d ?? []) };
  if (holidays) out.holidays = true;
  return out;
}

const dayLong = (s: Session[]): boolean => s.some(([a, b]) => a === 0 && b === 1440);
/** Times as the plan writes them on this phone: "9:00 AM", or "09:00" */
const span = (s: Session[]): string => (s.length ? (dayLong(s) ? "24 hours" : s.map(([a, b]) => `${fmtMinutes(a)} to ${fmtMinutes(b)}`).join(" and ")) : "closed");

/**
 * The whole week in words: "Open 24 hours", "Every day 9:00 AM to 6:00 PM",
 * "Mon to Fri 9:00 AM to 5:00 PM, Sat 9:00 AM to 1:00 PM, Sun closed". null when the hours are not understood.
 */
export function hoursText(h: Hours | null): string | null {
  if (!h) return null;
  const tail = h.holidays ? " (public holidays differ)" : "";
  if (h.always || h.week?.every(dayLong)) return `Open 24 hours${tail}`;
  if (h.daylight) return `Sunrise to sunset${tail}`;
  const week = h.week!;
  const key = week.map(span);
  if (key.every((k) => k === key[0])) return `Every day ${key[0]}${tail}`;
  const runs: string[] = [];
  for (let i = 0; i < 7; ) {
    let j = i;
    while (j + 1 < 7 && key[j + 1] === key[i]) j++;
    runs.push(`${i === j ? NAMES[i] : j === i + 1 ? `${NAMES[i]} and ${NAMES[j]}` : `${NAMES[i]} to ${NAMES[j]}`} ${key[i]}`);
    i = j + 1;
  }
  return runs.join(", ") + tail;
}

/**
 * One day's listed hours: "Tue 9:00 AM to 6:00 PM", "Closed on Sun". `weekday` is 0 for Monday.
 * null when the hours are not understood. It says what the map lists, not that the place is open.
 */
export function hoursOn(h: Hours | null, weekday: number): string | null {
  if (!h) return null;
  if (h.always) return "Open 24 hours";
  if (h.daylight) return "Sunrise to sunset";
  const s = h.week![((weekday % 7) + 7) % 7];
  const name = NAMES[((weekday % 7) + 7) % 7];
  return dayLong(s) ? "Open 24 hours" : s.length ? `${name} ${span(s)}` : `Closed on ${name}`;
}

/** What to show for a place: its hours in words, or "Hours unknown" */
export function hoursLine(raw: string | undefined | null, weekday?: number): string {
  const h = parseHours(raw);
  const text = weekday === undefined ? hoursText(h) : hoursOn(h, weekday);
  return text ?? "Hours unknown";
}

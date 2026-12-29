import { addDays, diffDays, parseISODate, toISODate } from "../dates";
import { asciiDigits } from "../digits";
import { DAY_START, LIMITS, clockOf, minutesOfClock, normalizeDraft, parseClock, shorten, type DraftDay, type DraftStop, type ImportDraft, type TransportMode } from "./draft";
import { headOf, minutesSaid, sectionOf, type Section, type TableHead } from "./sections";
import { ABOUT_WORDS, AT_WORDS, CJK_DAY, DAYPART_NEEDS_DASH, DAYPART_WORDS, DAY_WORDS, DAY_WORDS_AFTER, EXACT_WORDS, MONTH_WORDS, NUMBER_WORDS, OCLOCK_WORDS, TO_WORDS, WHEN_WORDS, WORD_END, anyOf, cjkNumber } from "./words";

/**
 * The offline reader: turns structured plans ("Day 1 (Dec 18):" / "07:15 AM - Flight …",
 * WhatsApp messages, text PDFs with day-wise lists, day-by-day brochures) into a draft without
 * the network. Free-form brochures and scanned PDFs are Gemini's job (see gemini.ts).
 *
 * It never makes up a clock time. A line the plan gives no time for becomes a stop marked
 * `noTime`; only a part of the day in English ("Evening: …") gets a rough time, marked estimated.
 * Words in other languages come from the lists in words.ts.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY_RE = "(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|sday|urday)?";

/** "27 Dis 2026", "18 décembre", "5 de mayo de 2027", "18. Dezember 2026", "18 दिसंबर": day, then a month from words.ts. */
const WORLD_DATE_RE = new RegExp(`(?:^|[^\\p{L}\\p{N}])((\\d{1,2})(?:\\.|er|º)?\\s*(?:de\\s+|du\\s+)?(${anyOf(MONTH_WORDS.flat())})${WORD_END}\\.?(?:[\\s,\\-/.]*(?:de\\s+)?(\\d{4})(?!\\d))?)`, "u");

/**
 * A date in figures: 18/12, 18/12/2026, 6/14/27, 18.12.2026, 18-12-2026. A dot or a dash needs
 * a year, so a clock time ("8.30") or a range ("10-12") is never taken for a date.
 */
const NUMERIC_DATE_RE = /(?:^|[^\d/.\-])((\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?|(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})|(\d{1,2})-(\d{1,2})-(\d{4}))(?![\d/])/;

/** Which number comes first in a date written in figures: the day (18/12, most of the world) or the month (12/18, US). */
export type DateOrder = "dmy" | "mdy";

interface NumericDate {
  text: string;
  a: number;
  b: number;
  year: number | null;
}

function numericParts(s: string): NumericDate | null {
  const m = s.match(NUMERIC_DATE_RE);
  if (!m) return null;
  const [a, b, y] = m[2] !== undefined ? [m[2], m[3], m[4]] : m[5] !== undefined ? [m[5], m[6], m[7]] : [m[8], m[9], m[10]];
  return { text: m[1], a: +a, b: +b, year: y ? +y : null };
}

/** A number above 12 can only be the day, whatever the rest of the document does; otherwise the document's order decides. */
function numericDate(p: NumericDate, ref: string, order: DateOrder): string | null {
  const dayFirst = p.a > 12 ? true : p.b > 12 ? false : order === "dmy";
  const [day, month] = dayFirst ? [p.a, p.b] : [p.b, p.a];
  return month >= 1 && month <= 12 ? withYear(day, month - 1, p.year, ref) : null;
}

/**
 * Year for a day/month with no year: the first one that puts it after `ref`, allowing two months back. The year
 * before is looked at too: a plan that starts on 30 December, for a trip set for 5 January, is a week off, not a year.
 */
function withYear(day: number, month: number, year: number | null, ref: string): string | null {
  const r = parseISODate(ref);
  const on = (y: number) => {
    const dt = new Date(y, month, day);
    return dt.getMonth() === month && dt.getDate() === day ? dt : null;
  };
  if (year !== null) {
    const dt = on(year < 100 ? year + 2000 : year);
    return dt && toISODate(dt);
  }
  // Five years on, for 29 February
  for (let y = r.getFullYear() - 1; y <= r.getFullYear() + 4; y++) {
    const dt = on(y);
    if (dt && diffDays(dt, r) >= -60) return toISODate(dt);
  }
  return null;
}

/** A date written with a year-first or a month name, in English or a language from words.ts. */
function namedDate(s: string, ref: string): { date: string; match: string } | null {
  let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) {
    const d = withYear(+m[3], +m[2] - 1, +m[1], ref);
    if (d) return { date: d, match: m[0] };
  }
  m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]*${MONTH_RE}\\b\\.?(?:[\\s,\\-/.]*('?\\d{4}|'\\d{2}))?`));
  if (m) {
    const d = withYear(+m[1], MONTHS.indexOf(m[2].slice(0, 3)), m[3] ? +m[3].replace("'", "") : null, ref);
    if (d) return { date: d, match: m[0] };
  }
  m = s.match(new RegExp(`\\b${MONTH_RE}\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4}))?`));
  if (m) {
    const d = withYear(+m[2], MONTHS.indexOf(m[1].slice(0, 3)), m[3] ? +m[3] : null, ref);
    if (d) return { date: d, match: m[0] };
  }
  m = s.match(WORLD_DATE_RE);
  if (m) {
    const word = m[3].replace(/\s+/g, " ");
    const d = withYear(+m[2], MONTH_WORDS.findIndex((names) => names.includes(word)), m[4] ? +m[4] : null, ref);
    if (d) return { date: d, match: m[1] };
  }
  return null;
}

const RANGE_JOIN = "\\s*(?:-|–|—|to|till|until|bis|al|au)\\s*";
const ORD = "(?:st|nd|rd|th)?";
const YEAR = "(?:,?\\s*(\\d{4}))?";
/** "14 to 16 June 2027", "23 – 31 January" */
const DAYS_MONTH_RE = new RegExp(`\\b(\\d{1,2})${ORD}${RANGE_JOIN}(\\d{1,2})${ORD}\\s*(?:of\\s+)?${MONTH_RE}\\b\\.?${YEAR}`);
/** "June 14 to 16, 2027" */
const MONTH_DAYS_RE = new RegExp(`\\b${MONTH_RE}\\b\\.?\\s*(\\d{1,2})${ORD}${RANGE_JOIN}(\\d{1,2})${ORD}\\b(?!\\s*(?::|am|pm))${YEAR}`);
/** "30 Dec to 2 Jan 2027" */
const TWO_DATES_RE = new RegExp(`\\b(\\d{1,2})${ORD}\\s*${MONTH_RE}\\b\\.?${YEAR}${RANGE_JOIN}(\\d{1,2})${ORD}\\s*${MONTH_RE}\\b\\.?${YEAR}`);

/** The first day of a stretch of dates ("14 to 16 June 2027" is the 14th). Each of its days is a real date, or it is no such stretch. */
export function findDates(text: string, ref: string): { date: string; end: string; match: string } | null {
  const s = text.toLowerCase();
  const month = (m: string) => MONTHS.indexOf(m.slice(0, 3));
  const year = (y: string | undefined) => (y ? +y : null);
  const made = (a: string | null, b: string | null, match: string) => (a && b && b > a && diffDays(parseISODate(b), parseISODate(a)) < 90 ? { date: a, end: b, match } : null);
  let m = s.match(TWO_DATES_RE);
  if (m) {
    const end = withYear(+m[4], month(m[5]), year(m[6]) ?? year(m[3]), ref);
    let start = withYear(+m[1], month(m[2]), year(m[3]) ?? (end ? +end.slice(0, 4) : null), ref);
    if (start && end && start > end) start = withYear(+m[1], month(m[2]), +end.slice(0, 4) - 1, ref);
    return made(start, end, m[0]);
  }
  m = s.match(DAYS_MONTH_RE);
  if (m) return made(withYear(+m[1], month(m[3]), year(m[4]), ref), withYear(+m[2], month(m[3]), year(m[4]), ref), m[0]);
  m = s.match(MONTH_DAYS_RE);
  if (m) return made(withYear(+m[2], month(m[1]), year(m[4]), ref), withYear(+m[3], month(m[1]), year(m[4]), ref), m[0]);
  return null;
}

/**
 * Finds a calendar date in a line: 2026-12-18, 18 Dec (2026), Dec 18th, 27 Dis 2026, 18/12(/2026).
 * `order` says how a date in figures is read when neither number is above 12 (see dateOrder).
 */
export function findDate(text: string, ref: string, allowNumeric = true, order: DateOrder = "dmy"): { date: string; match: string } | null {
  const s = text.toLowerCase();
  const several = findDates(s, ref);
  if (several) return { date: several.date, match: several.match };
  const named = namedDate(s, ref);
  if (named || !allowNumeric) return named;
  const p = numericParts(s);
  const date = p && numericDate(p, ref, order);
  return p && date ? { date, match: p.text } : null;
}

/**
 * Day-first or month-first, for the dates a document writes in figures. Decided from the
 * evidence, strongest first; day-first only when nothing decides it:
 *  1. a number above 12 in one position ("6/14" can only be 14 June, "27/12" only 27 December);
 *  2. the run of dates: a plan's days follow each other, so the order under which the dates
 *     step forward day by day (or by the gap between their "Day N" numbers) is the right one.
 *     1/3, 1/4, 1/5 is 3, 4, 5 January, not the first of March, April and May;
 *  3. the trip's own dates: the order that puts more of the dates inside the trip.
 */
export function dateOrder(dates: { a: number; b: number; year: number | null; day?: number | null }[], ref: string, end: string = ref): DateOrder {
  const dayProof = dates.filter((d) => d.a > 12 && d.b <= 12).length;
  const monthProof = dates.filter((d) => d.b > 12 && d.a <= 12).length;
  if (dayProof !== monthProof) return dayProof > monthProof ? "dmy" : "mdy";

  const read = (order: DateOrder) => dates.map((d) => ({ iso: numericDate({ ...d, text: "" }, ref, order), day: d.day ?? null }));
  const run = (order: DateOrder) => {
    const seen = read(order).filter((d) => d.iso);
    let steps = 0;
    for (let i = 1; i < seen.length; i++) {
      const gap = diffDays(parseISODate(seen[i].iso!), parseISODate(seen[i - 1].iso!));
      const want = seen[i].day !== null && seen[i - 1].day !== null ? seen[i].day! - seen[i - 1].day! : null;
      if (want !== null && want > 0 ? gap === want : gap >= 1 && gap <= 7) steps++;
    }
    return steps;
  };
  const byRun = run("mdy") - run("dmy");
  if (byRun !== 0) return byRun > 0 ? "mdy" : "dmy";

  const inTrip = (order: DateOrder) => read(order).filter((d) => d.iso && d.iso >= ref && d.iso <= end).length;
  return inTrip("mdy") > inTrip("dmy") ? "mdy" : "dmy";
}

/** Drop bullets, numbering and leading emoji; collapse spaces. */
function clean(line: string): string {
  return line
    .replace(/[\u200b-\u200f\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:\d{1,2}[.)]\s+(?=\D))/, "")
    .replace(/^(?:>\s*)+/, "")
    .replace(/^[^\p{L}\p{N}(]+/u, "")
    .replace(/[*_~]+/g, "")
    .trim();
}

function trimEdges(t: string): string {
  return t
    .replace(/^[\s:.\-–—|,)(]+|[\s:.\-–—|,(]+$/g, "")
    .replace(/\(\s*\)/g, "")
    .trim();
}

const ROUTE_RE = new RegExp(`^[\\p{Lu}][\\p{L} .'-]{1,30}( ${anyOf(TO_WORDS)} [\\p{Lu}][\\p{L} .'-]{1,30})+$`, "u");
const TO_RE = new RegExp(` ${anyOf(TO_WORDS)} `, "gu");

function tidyTitle(t: string): string {
  const s = trimEdges(t);
  // "Varanasi to Ayodhya" → "Varanasi → Ayodhya"
  return ROUTE_RE.test(s) ? s.replace(TO_RE, " → ") : s;
}

/** Parts of the day. An exact word (noon, midnight) is a clock time; the rest are rough and marked estimated. */
const PART_OF_DAY: [RegExp, string, boolean?][] = [
  [new RegExp(`^(?:12\\s*)?${anyOf(EXACT_WORDS.noon)}${WORD_END}`, "iu"), "12:00", true],
  [new RegExp(`^(?:12\\s*)?${anyOf(EXACT_WORDS.midnight)}${WORD_END}`, "iu"), "00:00", true],
  [/^early morning\b/i, "06:00"],
  [/^(?:morning|breakfast)\b/i, "09:00"],
  [/^(?:forenoon|before noon|late morning)\b/i, "10:30"],
  [/^lunch\b/i, "13:00"],
  [/^afternoon\b/i, "15:00"],
  [/^sunset\b/i, "17:30"],
  [/^evening\b/i, "18:00"],
  [/^dinner\b/i, "20:00"],
  [/^late night\b/i, "23:00"],
  [/^night\b/i, "21:00"],
];

/** "2:00 - 4:00 PM", "1 - 3 PM", "9-11 am", "9:30 AM – 12:00 PM", "14:00-16:30" */
const SPAN_HEAD = /^(?:(at|from|between|around|approx\.?|~)\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\b\.?|p\.?m\b\.?)?\s*(?:-|–|—|to\b|till\b|until\b|and\b)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\b\.?|p\.?m\b\.?|noon\b|hrs?\b)?(?![\d:.]\d)/i;
/** What follows a figure that is not a time: "12.50 euro each", "4.50 km walk" */
const NOT_A_CLOCK = /^\s*(?:euros?|eur|usd|inr|gbp|aed|sgd|rm|rs\.?|rupees?|dollars?|pounds?|baht|yen|lakhs?|k(?:ilo)?m(?:eter|etre)?s?|miles?|mi|met(?:er|re)s?|m|kg|litres?|percent|per|each|pp|pax|nights?|days?|hours?|h(?:ou)?rs? (?:drive|walk|trek|flight|by)|min(?:ute)?s?)\b|^\s*[€$£₹%¥]/i;

const TIME_HEAD = /^(?:(?:at|by|from|around|approx\.?|~)\s*)?(\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\d{1,2}[:.]\d{2}(?:\s*(?:hrs?|hours))?|(?:[01]\d|2[0-3])[0-5]\d\s*(?:hrs?|hours))(?:\s*(?:-|–|—|to)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?|hrs?)?)?\b/i;

type Daypart = keyof typeof DAYPART_WORDS;
const same = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, " ") === b;
const daypartOf = (word: string) => (Object.keys(DAYPART_WORDS) as Daypart[]).find((k) => DAYPART_WORDS[k].some((w) => same(word, w)));
const exactOf = (word: string) => (Object.keys(EXACT_WORDS) as (keyof typeof EXACT_WORDS)[]).find((k) => EXACT_WORDS[k].some((w) => same(word, w)));

const ALL_DAYPARTS = Object.values(DAYPART_WORDS).flat();
const LEAD_RE = new RegExp(`^(${anyOf([...AT_WORDS, ...ABOUT_WORDS])})(?![\\p{L}\\p{M}])\\s*`, "iu");
const ABOUT_RE = new RegExp(`^${anyOf(ABOUT_WORDS)}`, "iu");
const PART_BEFORE_RE = new RegExp(`^(${anyOf(ALL_DAYPARTS)})${WORD_END}\\s*(?=\\d)`, "iu");
const OCLOCK_RE = new RegExp(`^\\s*${anyOf(OCLOCK_WORDS)}${WORD_END}\\.?`, "iu");
const PART_AFTER_RE = new RegExp(`^\\s*(${anyOf([...ALL_DAYPARTS, ...Object.values(EXACT_WORDS).flat()])})${WORD_END}\\.?`, "iu");
const WORLD_CLOCK_RE = /^(?:([01]\d|2[0-3])([0-5]\d)(?!\d)|(\d{1,2})(?:(?:[:.]|\s?h\s?)(\d{2})(?!\d)|\s?(h)(?![\p{L}\p{N}]))?(?!\d))/iu;

/** What follows a clock: "baje", "Uhr", then a part of the day ("ptg", "de la tarde", "noon"). */
function afterClock(rest: string): { oclock: boolean; part?: Daypart; exact?: "noon" | "midnight"; rest: string } {
  const o = rest.match(OCLOCK_RE);
  const s = o ? rest.slice(o[0].length) : rest;
  const p = s.match(PART_AFTER_RE);
  if (!p || (DAYPART_NEEDS_DASH.some((w) => same(p[1], w)) && !/^\s*[:\-–—|]/.test(s.slice(p[0].length)))) return { oclock: !!o, rest: s };
  return { oclock: !!o, part: daypartOf(p[1]), exact: exactOf(p[1]), rest: s.slice(p[0].length) };
}

/** The hour once the part of the day is known; null when the two don't fit ("11 midnight"). */
function hourIn(h: number, part: Daypart | undefined, exact: "noon" | "midnight" | undefined): number | null {
  if (exact && h === 12) return exact === "noon" ? 12 : 0;
  if (part === "am") return h === 12 ? 0 : h;
  if (part === "pm") return h < 12 ? h + 12 : h;
  if (part === "noon") return h >= 1 && h <= 4 ? h + 12 : h;
  if (part === "night") return h === 12 ? 0 : h >= 5 && h <= 11 ? h + 12 : h;
  return exact ? null : h;
}

const hhmm = (h: number, min: number) => (h >= 0 && h <= 23 && min >= 0 && min <= 59 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : null);
const afterSeparators = (s: string) => s.replace(/^[\s:.\-–—|•>)]+/, "").trim();

interface StopHead {
  clock: string;
  /** "9:30 AM – 12:00 PM": when the visit ends */
  until?: string;
  /** The plan's own words, when they are not a clock */
  said?: string;
  /** "7:15" with no AM/PM: may need +12h to keep the day in order */
  bare: boolean;
  estimated: boolean;
  rest: string;
}

/**
 * Times as the rest of the world writes them: "14h30", "9h - …", "Jam 17:00", "Pukul 8.30 pagi",
 * "0600 - …", "9 pagi", "subah 9 baje", "शाम 5:30 बजे", "9 Uhr", "12 noon". Tried only after the
 * English pattern, and digits alone are never a time: something beside them has to say so.
 */
function worldHead(line: string): StopHead | null {
  let s = line;
  const lead = s.match(LEAD_RE);
  if (lead) s = s.slice(lead[0].length);
  const before = s.match(PART_BEFORE_RE);
  if (before) s = s.slice(before[0].length);
  const c = s.match(WORLD_CLOCK_RE);
  if (!c) return null;
  const four = c[1] !== undefined;
  const h = +(c[1] ?? c[3]);
  const min = +(c[2] ?? c[4] ?? 0);
  const hForm = /h/i.test(c[0]);
  const a = afterClock(s.slice(c[0].length));
  const part = before ? daypartOf(before[1]) : a.part;
  const worded = !!part || !!a.exact || a.oclock;
  const dash = /^\s*[:\-–—|]/.test(a.rest);
  const isClock = four
    ? worded || (dash && h !== 20) // "0600 - Assemble" yes; "2026 - a year" no
    : c[4] !== undefined
      ? worded || hForm || !!lead
      : hForm
        ? worded || dash || /^\s+\p{Lu}/u.test(a.rest) // "9h - Petit déjeuner", "10h Louvre" yes; "2h de marche" no
        : a.oclock || !!a.exact || !!a.part || (!!before && dash);
  if (!isClock) return null;
  const hour = hourIn(h, part, a.exact);
  const clock = hour === null ? null : hhmm(hour, min);
  const rest = afterSeparators(a.rest);
  if (!clock || !rest || !/\p{L}/u.test(rest)) return null;
  return { clock, bare: !worded && !hForm && !four, estimated: !!lead && ABOUT_RE.test(lead[1]), rest };
}

const isPm = (mer: string) => /^p/i.test(mer);

/** A stretch of time at the start of a line. AM or PM said once goes for both ends: "2:00 - 4:00 PM" is 2 in the afternoon. */
function spanHead(line: string): StopHead | null {
  const m = line.match(SPAN_HEAD);
  if (!m) return null;
  const [all, lead, h1, m1, a1, h2, m2, b2] = m;
  const a2 = /^noon/i.test(b2 ?? "") ? "pm" : /^h/i.test(b2 ?? "") ? undefined : b2;
  // Two bare numbers are rooms or people; both ends in full ("9:00-11:30") need no AM or PM
  if (!a1 && !a2 && !(m1 && m2)) return null;
  if (a1 && !a2 && !m2) return null;
  if (+h1 > 23 || +h2 > 24 || (a1 && +h1 > 12) || (a2 && +h2 > 12)) return null;
  const of = (h: string, min: string | undefined, pm: boolean | null) => (pm === null ? +h * 60 : ((+h % 12) + (pm ? 12 : 0)) * 60) + +(min ?? 0);
  let from: number;
  let to: number;
  if (a1 && a2) [from, to] = [of(h1, m1, isPm(a1)), of(h2, m2, isPm(a2))];
  else if (a2) {
    to = of(h2, m2, isPm(a2));
    from = +h1 > 12 ? of(h1, m1, null) : of(h1, m1, isPm(a2));
    // "11 - 1 PM" starts in the morning
    if (from >= to) from = of(h1, m1, !isPm(a2));
  } else if (a1) {
    from = of(h1, m1, isPm(a1));
    to = of(h2, m2, isPm(a1));
    if (to <= from) to += 12 * 60;
  } else [from, to] = [of(h1, m1, null), of(h2, m2, null)];
  const tail = line.slice(all.length);
  if (NOT_A_CLOCK.test(tail)) return null;
  const rest = afterSeparators(tail);
  if (!rest || !/\p{L}/u.test(rest)) return null;
  return { clock: clockOf(from), ...(to > from && to < 24 * 60 ? { until: clockOf(to) } : {}), bare: !a1 && !a2, estimated: /^(?:around|approx|~)/i.test(lead ?? ""), rest };
}

/** "07:15 AM - Flight …", "7.15pm: …", "0715 hrs Flight", "2.00 ptg - Ziarah", "14h30 Déjeuner", "10 o'clock Orsay", "Evening – Ganga Aarti" */
function stopHead(line: string): StopHead | null {
  const span = spanHead(line);
  if (span) return span;
  const oclock = line.match(/^(?:(?:at|from|by|around)\s+)?(\d{1,2})\s*o['’]?\s?clock\b\s*(?:in the\s+(morning|afternoon|evening)|at\s+(night))?/i);
  if (oclock && +oclock[1] <= 23) {
    const part = (oclock[2] ?? oclock[3])?.toLowerCase();
    const hour = !part ? +oclock[1] : (+oclock[1] % 12) + (part === "morning" ? 0 : 12);
    const rest = afterSeparators(line.slice(oclock[0].length));
    if (rest && /\p{L}/u.test(rest)) return { clock: hhmm(hour, 0)!, bare: !part, estimated: /^around/i.test(line), rest };
  }
  const m = line.match(TIME_HEAD);
  if (m && !(!/[ap]\.?m|h/i.test(m[1]) && NOT_A_CLOCK.test(line.slice(m[0].length)))) {
    const raw = m[1];
    let clock = parseClock(raw);
    let tail = line.slice(m[0].length);
    const meridiem = /[ap]\.?m/i.test(raw);
    let worded = false;
    if (clock && !meridiem) {
      // "2.00 ptg", "9:00 Uhr", "12:00 noon": the word after the clock finishes the time
      const a = afterClock(tail);
      const hour = a.part || a.exact ? hourIn(+clock.slice(0, 2), a.part, a.exact) : null;
      if (hour !== null) clock = hhmm(hour, +clock.slice(3));
      if (hour !== null || a.oclock) {
        tail = a.rest;
        worded = true;
      }
    }
    const rest = afterSeparators(tail);
    if (clock && rest && /\p{L}/u.test(rest)) {
      return { clock, bare: !worded && !meridiem && !/h/i.test(raw), estimated: /^(?:around|approx|~)/i.test(line), rest };
    }
  }
  const world = worldHead(line);
  if (world) return world;
  for (const [re, clock, exact] of PART_OF_DAY) {
    const p = line.match(re);
    if (!p) continue;
    const rest = afterSeparators(line.slice(p[0].length));
    // "Evening: Ganga Aarti" yes; "Evening walk on the ghats" is a stop called that
    const said = exact ? {} : { said: p[0] };
    if (rest && /^[\s]*[:\-–—|]/.test(line.slice(p[0].length))) return { clock, bare: false, estimated: !exact, rest, ...said };
    if (rest && /^(?:at|visit|in)\b/i.test(rest)) {
      const place = rest.replace(/^(?:visit(?:ing)?(?: to)?|at|in)\s+/i, "");
      return { clock, bare: false, estimated: !exact, rest: place.charAt(0).toUpperCase() + place.slice(1), ...said };
    }
  }
  return null;
}

const TAIL_CLOCK = "\\d{1,2}(?:[:.]\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)|\\d{1,2}:\\d{2}|\\d{1,2}h(?:\\d{2})?";
const TAIL_RE = new RegExp(`^(.*?\\p{L}.*?)(?:\\s*[,;–—(|@-]\\s*|\\s+)(?:(?:at|from|around|@)\\s+)?((?:${TAIL_CLOCK})(?:\\s*(?:-|–|to)\\s*(?:${TAIL_CLOCK}))?)\\)?$`, "iu");
/** Words that make the time at the end about something else: "Gates close at 5 pm", "Leave by 2 pm" */
const TAIL_ABOUT = /\b(?:clos(?:e|es|ed|ing)|opens?|opening|until|till|before|after|by|between|and|or|than|latest|last (?:entry|ferry|boat|bus|train)|hours|timings?|from|not|don['’]?t|never|if)\s*$|\b(?:clos(?:e|es|ed|ing)|opens?|if|don['’]?t)\b/i;
const TAIL_PART = /^(.*?\p{L}.*?)(?:,\s*|\s+)(in the (?:early |late )?(?:morning|afternoon|evening)|(?:early |late )?(?:morning|afternoon|evening)|at (?:sunrise|sunset|night|lunch(?:time)?|noon|dusk|dawn)|tonight)$/iu;
const PART_CLOCK: [RegExp, string][] = [[/early morning|sunrise|dawn/i, "06:00"], [/late morning/i, "10:30"], [/morning/i, "09:00"], [/noon$/i, "12:00"], [/lunch/i, "13:00"], [/afternoon/i, "15:00"], [/sunset|dusk/i, "17:30"], [/evening/i, "18:00"], [/night/i, "21:00"]];

/** The time after the place: "Louvre 9 am", "Lunch at 1 pm", "Eiffel Tower, 6:30 PM", "Market in the evening". */
function stopTail(line: string): StopHead | null {
  if (line.length > 90 || /[.!?]$/.test(line.replace(/[ap]\.m\.$/i, ""))) return null;
  const part = line.length <= 60 ? line.match(TAIL_PART) : null;
  if (part && !TAIL_ABOUT.test(part[1])) {
    const clock = PART_CLOCK.find(([re]) => re.test(part[2]))![1];
    return { clock, bare: false, estimated: clock !== "12:00", rest: trimEdges(part[1]), said: part[2] };
  }
  const m = line.match(TAIL_RE);
  if (!m || TAIL_ABOUT.test(m[1])) return null;
  const head = stopHead(`${m[2]} ${trimEdges(m[1])}`);
  return head && /\p{L}{2}/u.test(head.rest) ? head : null;
}

/** What stands in the first cell of a timetable: a clock, or the plan's own words for when ("Morning (slot)", "Before 8:45 PM", "After darshan") */
function whenCell(cell: string, rest: string): { head: StopHead | null; when: string } {
  const head = stopHead(`${cell} ${rest}`);
  if (head && head.rest === rest) return { head, when: "" };
  const about = cell.match(/^(?:before|by|until|after|from|around|about|approx\.?|~)\s+(.+)$/i);
  const clock = about ? parseClock(about[1]) : null;
  if (clock) return { head: { clock, bare: false, estimated: true, said: cell, rest }, when: "" };
  const part = PART_CLOCK.find(([re]) => new RegExp(`^(?:in the |the )?(?:${re.source})\\b`, "i").test(cell));
  if (part) return { head: { clock: part[1], bare: false, estimated: true, said: cell, rest }, when: "" };
  return { head: null, when: cell };
}

const WHEN_START_RE = new RegExp(`^${anyOf(WHEN_WORDS.starts)}${WORD_END}`, "iu");
const WHEN_END_RE = new RegExp(`${anyOf(WHEN_WORDS.ends)}$`, "iu");
const PART_ONLY_RE = new RegExp(`^${anyOf(ALL_DAYPARTS)}$`, "iu");

/**
 * "After Subuh - Inner ziarah", "Selepas Isyak - Taklimat", "Petang - Ziarah luar": the plan says
 * when without a clock. The words before the dash are the when, the rest is the stop.
 */
function whenLine(line: string): { when: string; rest: string } | null {
  const m = line.match(/^(.{2,40}?)(?:\s+[-–—|]\s+|:\s+)(.+)$/u);
  if (!m) return null;
  const when = m[1].trim();
  if (when.split(/\s+/).length > 5 || !/\p{L}/u.test(m[2])) return null;
  return WHEN_START_RE.test(when) || WHEN_END_RE.test(when) || PART_ONLY_RE.test(when) ? { when, rest: m[2].trim() } : null;
}

const MODE_RULES: [TransportMode, RegExp][] = [
  ["boat", /\b(?:boat|ferry|cruise|bajra|shikara|houseboat|speedboat|launch|kayak)\b/i],
  ["bus", /\b(?:bus|volvo|ksrtc|msrtc|apsrtc|tsrtc|tnstc|gsrtc|redbus|sleeper coach)\b/i],
  ["train", /\b(?:train|express|exp\b|rajdhani|shatabdi|vande bharat|duronto|garib rath|humsafar|tejas|junction|jn\b|railway|rly|coach [a-z]\d|sleeper class|3ac|2ac|3a\b|2a\b|1a\b|pnr)\b/i],
  ["flight", /\b(?:flight|fly|flies|indigo|air india|vistara|akasa|spicejet|air asia|go first|emirates|[a-z0-9]{2}[- ]?\d{3,4}\b.*(?:→|->|to)|airlines?)\b/i],
  ["cab", /\b(?:cab|taxi|uber|ola|transfer|pick-?up|tempo traveller|innova|ertiga|chauffeur)\b/i],
  // The group's own car (self-drive road trips)
  ["car", /\b(?:drive|driving|road ?trip|car|self-?drive)\b/i],
];

/** Hotels, stadiums and museums carry the names of trains, airlines and buses: "Holiday Inn Express", "Emirates Stadium" */
const VENUE_RE = /\b(?:hotel|inn|hostel|resort|lodge|suites?|homestay|guest ?house|museum|stadium|gallery|theat(?:er|re)|cinema|restaurant|caf[eé]|mall|park|arena|tower|check-?(?:in|out)|showroom)\b/i;
/** Words that mean a journey on their own, whatever the place is called */
const RIDE_RE = /\b(?:flight|fly|flies|train|bus|ferry|boat|cruise|cab|taxi|transfer|pick-?up|drive|driving|car|self-?drive|railway|pnr|coach)\b|→|->/i;

export function detectMode(text: string): TransportMode {
  if (VENUE_RE.test(text) && !RIDE_RE.test(text)) return "stop";
  for (const [mode, re] of MODE_RULES) if (re.test(text)) return mode;
  return "stop";
}

/** One row of a table of leaving times, in words: "Leaving at 5:00 AM. Reach Srisailam: ~10:15. …" */
function leaveLine(cells: string[], names: string[], foot = ""): string {
  const told = foot.includes(" ") && names.length === cells.length - 1 ? [names[0], foot, ...names.slice(1)] : names.length === cells.length ? names : [];
  const when = `Leaving ${/^\d/.test(cells[0]) ? "at " : ""}${cells[0].charAt(0).toLowerCase()}${cells[0].slice(1)}`;
  const parts = cells.slice(1).flatMap((c, i) => (c && !/^[–—-]$/.test(c) ? [`${told[i + 1] && i + 2 < cells.length ? `${told[i + 1]}: ` : ""}${c.replace(/[.;,]$/, "")}`] : []));
  return `${[when, ...parts].join(". ")}.`;
}

/** "Assi Ghat Heritage Stay - Pre-booked cab • Check-in" → place + note */
function splitPlace(rest: string): { place: string; note: string } {
  const optional = rest.match(/^optional(?:ly)?\s*[:–—-]\s*(.+)$/i);
  if (optional) {
    const s = splitPlace(optional[1]);
    return { place: s.place.charAt(0).toUpperCase() + s.place.slice(1), note: ["Optional", s.note].filter(Boolean).join(". ") };
  }
  // Not a dash inside brackets: "Darshan slot (11:45 AM – 12:00 PM)"
  const m = rest.match(/^((?:[^()]|\([^()]*\))+?)\s+(?:—|–|-|\||•)\s+(.+)$/);
  // "Kadapa — tea stop" is a name; "Srisailam — parking; Sheeghra (quick) darshan ticket" is a place and what to do there
  if (m && (m[1].trim().split(/\s+/).length >= 2 || (m[2].length > 25 && /^[\p{Ll}\d]/u.test(m[2])))) return { place: m[1].trim(), note: m[2].trim() };
  // "…darshan; for Rahu-Ketu puja, do it before 6 PM", "Veerabhadra temple: hanging pillar, ceiling paintings"
  const more = rest.match(/^([^;]{4,70}?)(?:;\s+|:\s+(?=\p{Ll}))(.{8,})$/u);
  if (more && (more[1].match(/\(/g) ?? []).length === (more[1].match(/\)/g) ?? []).length) return { place: more[1].trim(), note: more[2].trim() };
  // "To Tirupati (39 km)", "Sakshi Ganapati darshan (on the way back)"; a height or a route belongs to the name
  const aside = rest.match(/^(.{3,}?)\s*\(([^()]*)\)$/);
  if (aside && /^(?:(?:on|near|at|in|for|from|with|by|the|parking|if|book|open|closed?|opens|free|quick|best|optional|only|about|early|late|before|after|short|carry|darshan|ticket|tickets|via)\b|\d[\d.,–-]*\s*(?:km|mi|hours?|h|min)|[₹$€£])/.test(aside[2]) && !/^\d[\d,.]*\s*(?:m|ft)\b/i.test(aside[2])) return { place: aside[1].trim(), note: aside[2].trim() };
  return { place: rest, note: "" };
}

const STAY_RE = /^(?:(?:night |overnight )?stay|overnight(?: stay)?|night halt|night|hotel|accommodation)\s*(?:[:\-–—]|at\b|in\b)\s*(.+)$/i;
/** Terms and prices: read, not used, and the check page says so */
const NOISE_RE = /\b(?:booking date|booked on|issued|invoice|printed|generated|valid till|payment|terms|cancellation|inclusions?|exclusions?|gst|total cost|per person)\b/i;
/** "Phone: +33 1 40 20 50 50", "Driver Ramesh 98200 12345": what a traveller needs most on the day */
const PHONE_RE = /(?:\+|\b)\d[\d\s()./-]{7,}\d\b/;
const isPhone = (l: string) => {
  const m = l.match(PHONE_RE);
  return !!m && m[0].replace(/\D/g, "").length >= 9 && m[0].replace(/\D/g, "").length <= 15 && !/\d{4}-\d{2}-\d{2}/.test(m[0]) && l.length <= 120;
};
const LINK_RE = /^(?:https?:\/\/|www\.|maps\.app\.goo\.gl|goo\.gl)\S+$/i;

const NUMBERED = `(?:${NUMBER_WORDS.join("|")})`;
/** "Day 1", "DAY 01 – Varanasi to Ayodhya (18 Dec)", "D2:", "Hari 3 - Madinah", "Jour 2", "दिन 4", "Day 4 & 5 Florence", "Days 6 and 7: Venice" */
const DAY_HEAD_RE = new RegExp(`^${anyOf([...Object.values(DAY_WORDS).flat(), "days"])}\\s*[-#.]?\\s*0?(\\d{1,2})(?!\\d)(?:\\s*(?:&|and|to|-|–|—|\\+)\\s*(?:${anyOf(["day", "days"])}\\s*)?0?(\\d{1,2})(?!\\d|[:./]\\d|\\s*(?:am|pm|hrs?|hours|nights?)|(?:st|nd|rd|th|er|\\.)?\\s*(?:de\\s+)?${anyOf(MONTH_WORDS.flat())}${WORD_END}))?\\s*(.*)$`, "iu");
const DAY_WORD_RE = new RegExp(`^day\\s+(${NUMBERED})\\b\\s*(.*)$`, "i");
/** "1. Tag: Ankunft", "2e jour", "3er día": read before the line's own numbering is stripped */
const DAY_HEAD_AFTER_RE = new RegExp(`^\\W*0?(\\d{1,2})(?:\\.|er|re|e|ème|eme|º|ª|do|ro|to)\\s*${anyOf(Object.values(DAY_WORDS_AFTER).flat())}${WORD_END}\\s*(.*)$`, "iu");
const DATE_LINE_RE = new RegExp(`^(?:${WEEKDAY_RE}\\b|\\d{1,2}(?:st|nd|rd|th)?\\b|${MONTH_RE}\\b|\\d{4}-)`, "i");
/** A line that is only a weekday, or one with a colon after it: "Monday", "Tue:", "Wednesday - Versailles" */
const WEEKDAY_HEAD_RE = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thur?s?|fri|sat|sun)\.?\s*(?:$|[:–—-]\s*(.*)$)/i;
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function dayHead(raw: string, line: string): { n: number; to?: number; rest: string } | null {
  const word = line.match(DAY_WORD_RE);
  if (word) return { n: NUMBER_WORDS.indexOf(word[1].toLowerCase()) + 1, rest: word[2] };
  const cjk = line.match(CJK_DAY);
  if (cjk) return { n: cjkNumber(cjk[1] ?? cjk[3]), rest: cjk[2] ?? cjk[4] ?? "" };
  const m = line.match(DAY_HEAD_RE);
  if (m) {
    // "Days 1, 3 and 6 have the longest drives", "Day 2 starts early": a sentence about days
    if (/^\s*(?:hrs?|hours|am|pm)\b|^\s*,\s*\d/i.test(m[3]) || (/^days\b/i.test(line) && !m[2])) return null;
    return { n: +m[1], ...(m[2] && +m[2] > +m[1] ? { to: +m[2] } : {}), rest: m[2] && +m[2] <= +m[1] ? line.slice(line.indexOf(m[2], line.indexOf(m[1]) + m[1].length)) : m[3] };
  }
  const after = raw.trim().match(DAY_HEAD_AFTER_RE);
  return after && !/^\s*(?:hrs?|hours|am|pm)\b/i.test(after[2]) ? { n: +after[1], rest: after[2] } : null;
}

/** "[18/12/26, 7:16:10 PM] Jo: 10 am Amber Fort", "18/12/2026, 19:16 - Jo: 10 am Amber Fort": who wrote it and when is not the plan. */
const CHAT_RE = /^[\u200e\u200f\s]*(?:\[\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?\]|\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?\s+[-–])\s*/i;
const CHAT_SAYS_RE = /media omitted|end-to-end encrypted|this message was deleted|(?:image|video|audio|sticker|document) omitted|<attached:|missed (?:voice|video) call/i;

export function withoutChat(text: string): string {
  const lines = text.split(/\r?\n/);
  if (!lines.some((l) => CHAT_RE.test(l))) return text;
  return lines
    .flatMap((l) => {
      const m = l.match(CHAT_RE);
      if (!m) return [l];
      const said = l.slice(m[0].length);
      // "Jo: …" is a message; "Jo added Mei" is the chat talking
      const by = said.match(/^[^:]{1,40}:\s?/);
      return by && !CHAT_SAYS_RE.test(said) ? [said.slice(by[0].length)] : [];
    })
    .join("\n");
}

const HELLO_RE = /^(?:hi|hii+|hello|hey|dear|good (?:morning|evening|afternoon)|namaste|namaskar|hola|bonjour|salaam|assalam|jai|greetings)\b|\b(?:here(?:['’]s| is| are)|please find|pls find|sharing|see below|as discussed|final plan for our)\b/i;
/** A place in a line without a time: a stop of its own, not a note about the stop above */
const PLACE_WORD_RE = /\b(?:temple|mandir|market|bazaar|bazar|fort|museum|palace|beach|ghat|garden|gardens|lake|church|mosque|cathedral|bridge|tower|caves?|waterfalls?|falls|square|castle|monastery|stupa|viewpoint|zoo|aquarium|old town|old city|island|gallery|boat ride)\b/i;
const ABOUT_ABOVE_RE = /^(?:arriv|near|opposite|next to|behind|via|includ|guide|tickets?\b|entry|bring|carry|wear|note|remember|don['’]?t|no\b|with\b|at\b|in\b|on\b|from\b|to\b|take|book|pay|ask|meet|walk from|check|about|open|close|the same|also|optional|free|by\b|and\b|\d)/i;

/** Where a day's route ends, for the map pin: "Fly to Lukla (2,860m), trek to Phakding (2,610m)" → "Phakding". */
function destinationOf(place: string): string {
  const legs = place.split(new RegExp(`\\s(?:${anyOf(TO_WORDS)}|→|->)\\s`, "iu"));
  const last = legs.length > 1 ? legs[legs.length - 1].replace(/\([^)]*\)/g, " ").split(/[,;]/)[0].replace(/\s+/g, " ").trim() : "";
  return /^\p{Lu}/u.test(last) ? last : place;
}

interface WorkDay extends DraftDay {
  /** The day line's own words, before "A to B" became "A → B" */
  line: string;
  /** Lines with no time, and how many stops the day had when each was read */
  loose: { text: string; after: DraftStop | null; at: number }[];
  /** Started by a date alone: the "Day 3" that follows it is this same day */
  auto: boolean;
  /** Its weekday, when that is all the plan says (0 = Monday) */
  weekday?: number;
}

/** A stop the plan gives no time for. Its slot in the day is filled in at the end (see below). */
function untimed(text: string, when = ""): DraftStop {
  const { place, note } = splitPlace(text);
  return { time: "", estimated: true, noTime: true, place, note: [when, note].filter(Boolean).join(" • "), mode: detectMode(text), mapQuery: destinationOf(place) };
}

const isClockLine = (line: string) => /^(?:\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\d{1,2}:\d{2}|\d{1,2}h\d{0,2})(?:\s*(?:-|–|—|to)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)?[\s:–—-]*$/i.test(line);
const indentOf = (raw: string) => raw.length - raw.trimStart().length;
const bulleted = (raw: string) => /^\s*[•▪●◦*\-–]\s/.test(raw);
const FLAT_DAY = /^distance\b.*\bnight stay$/i;
const FLAT_LEGS = /^from\s+to\s+(?:km|kms|distance|miles)\b/i;

/** The words of a line that say something, to tell whether they went into the plan elsewhere */
const telling = (s: string) => (s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length > 2);

/**
 * `ref` is the trip's first day and `end` its last: they fill in a missing year and help tell
 * day-first dates from month-first ones. The cells of a table's row are set apart by tabs (see layout.ts).
 */
export function parseItineraryText(text: string, ref: string, opts: { end?: string } = {}): ImportDraft {
  const days: WorkDay[] = [];
  let cur: WorkDay | null = null;
  let last: DraftStop | null = null;
  let lastRaw = "";
  let docTitle = "";
  let section: Section | null = null;
  /** How many lines of a box have been read */
  let inBox = 0;
  let table: TableHead | null = null;
  let rows = 0;
  /** The table of leaving times under way: its rows, and what the day said about leaving late before it */
  let leaving: { cells: string[] }[] = [];
  let lateBefore = "";
  let before = "";
  let beforeThat = "";
  let now = "";
  /** The whole plan's dates ("14 to 16 June 2027"), from a line above its days */
  let span: { date: string; rest: string; fresh: boolean } | null = null;
  /** The day-by-day part is done: a day told in full is named again, with a summary or an analysis under it */
  let over = false;
  /** The plan lists its days first and tells them after */
  let overview = false;
  const general: string[] = [];
  const bookings: string[] = [];
  const carry: string[] = [];
  const unused: string[] = [];

  const all = asciiDigits(withoutChat(text).normalize("NFC"))
    .split(/\r?\n/)
    .map((raw) => ({ raw, line: clean(raw).slice(0, 1500) }));
  // "9:00 AM" on a line of its own, with the place on the next: one stop, as copied from a table or a web page
  const lines: typeof all = [];
  for (let i = 0; i < all.length; i++) {
    const next = all.slice(i + 1).find((l) => l.line);
    if (all[i].line && next && isClockLine(all[i].line) && !isClockLine(next.line) && !(stopHead(next.line) && !stopHead(next.line)!.said) && !dayHead(next.raw, next.line)) {
      const at = all.indexOf(next, i + 1);
      lines.push({ raw: `${all[i].raw} ${next.raw.trim()}`, line: `${all[i].line.replace(/[\s:–—-]+$/, "")} ${next.line}` });
      i = at;
    } else lines.push(all[i]);
  }

  // How this document writes dates in figures, from every day line and date line in it
  const figures = lines.flatMap(({ raw, line }) => {
    const dh = dayHead(raw, line);
    const where = dh ? dh.rest : DATE_LINE_RE.test(line) && !NOISE_RE.test(line) ? line : "";
    const p = where && !namedDate(where.toLowerCase(), ref) ? numericParts(where) : null;
    return p ? [{ ...p, day: dh?.n ?? null }] : [];
  });
  const order = dateOrder(figures, ref, opts.end);

  const startDay = (n: number | null, date: string | null, title: string, line = title): WorkDay => {
    const prev = days[days.length - 1];
    // "23 January, Saturday", then "Day 1" under it: one day
    if (n !== null && prev?.auto && !prev.title && !prev.stops.length && !prev.loose.length) {
      days.pop();
      date ??= prev.date;
    }
    const base = n === null && date ? days.find((d) => d.date) : undefined;
    const byDate = base ? base.day + diffDays(parseISODate(date!), parseISODate(base.date!)) : 0;
    const num = n ?? (byDate > 0 ? byDate : prev ? prev.day + 1 : 1);
    const existing = days.find((d) => (n !== null ? d.day === n : !!date && d.date === date));
    if (existing) {
      // Named in a list of days further up, and told in full here: what stood in that list is not its plan
      if ((overview || days.some((d) => d.day > existing.day)) && !existing.stops.some((s) => !s.noTime)) {
        overview = true;
        unused.push(...existing.loose.map((l) => l.text));
        existing.loose = [];
        existing.stops = [];
        if (title && existing.title) existing.title = "";
      }
      if (!existing.date && date) existing.date = date;
      if (!existing.title && title) {
        existing.title = title;
        existing.line = line;
      }
      return existing;
    }
    const d: WorkDay = { day: num, date, title, line, stay: "", stops: [], loose: [], auto: n === null };
    days.push(d);
    return d;
  };

  const addStop = (day: WorkDay, h: StopHead) => {
    let clock = h.clock;
    let until = h.until;
    const prev = [...day.stops].reverse().find((x) => !x.noTime);
    if (h.bare && prev) {
      const p = minutesOfClock(prev.time);
      const t = minutesOfClock(clock);
      if (t < p && t < 12 * 60 && t + 12 * 60 >= p) {
        clock = clockOf(t + 12 * 60);
        if (until && minutesOfClock(until) < 12 * 60) until = clockOf(minutesOfClock(until) + 12 * 60);
      }
    }
    const { place, note } = splitPlace(h.rest);
    const s: DraftStop = { time: clock, estimated: h.estimated, place, note, mode: detectMode(h.rest), mapQuery: place, ...(until ? { until } : {}), ...(h.said ? { said: h.said } : {}) };
    day.stops.push(s);
    return s;
  };
  const noteOn = (s: DraftStop, words: string) => {
    if (s.note.length + words.length > LIMITS.note) unused.push(words);
    else s.note = [s.note, words].filter(Boolean).join(" • ");
  };
  const dayOn = (date: string | null, n: number | null) => days.find((d) => (date ? d.date === date : d.day === n));

  /** A row of a table that has a head, or a timetable's row. False: read it as an ordinary line. */
  const row = (cells: string[]): boolean => {
    rows++;
    const said = cells.filter((c) => c && !/^[–—-]$/.test(c));
    if (table?.kind === "legs") {
      const [km, minutes] = [Number((cells[table.km] ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0] ?? 0), minutesSaid(cells[table.time] ?? "")];
      if (cur && cells[table.to] && km) (cur.legs ??= []).push({ from: cells[table.from], to: cells[table.to], km, minutes, ...(table.drive ? { drive: true } : {}) });
      else unused.push(said.join(", "));
      return true;
    }
    if (table?.kind === "places") {
      const { name, hours } = table;
      const place = { name: cells[name] ?? "", hours: cells[hours] ?? "", info: said.filter((c) => c !== cells[name] && c !== cells[hours]).join(". ") };
      if (cur && place.name) (cur.places ??= []).push({ ...place, hours: place.hours.replace(/^[–—-]$/, "") });
      else unused.push(said.join(", "));
      return true;
    }
    if (table?.kind === "day") {
      if (cur && table.stay >= 0 && cells[table.stay]) cur.stay ||= cells[table.stay];
      return true;
    }
    if (table?.kind === "days") {
      const date = findDate(cells[0], ref, true, order)?.date ?? null;
      const n = date ? null : +(cells[0].match(/\d{1,2}/)?.[0] ?? 0) || null;
      const day = dayOn(date, n);
      const stay = table.stay >= 0 ? cells[table.stay] : "";
      if (day) day.stay ||= stay ?? "";
      else if ((date || n) && !days.some((d) => d.stops.length)) {
        const { km } = table;
        const d = startDay(n, date, tidyTitle(cells.find((c, i) => i > 0 && i !== km && i !== (table as { stay: number }).stay && /\p{L}{2}/u.test(c)) ?? ""));
        if (stay) d.stay ||= stay;
      } else if (!/^total/i.test(cells[0])) unused.push(said.join(", "));
      return true;
    }
    if (table?.kind === "latest") {
      const day = dayOn(null, +(cells[table.day].match(/\d{1,2}/)?.[0] ?? 0));
      if (!day || !cells[table.latest]) unused.push(said.join(", "));
      else {
        const then = cells[table.after] ?? "";
        const from = table.from >= 0 && cells[table.from] ? ` ${cells[table.from]}` : "";
        day.late = [day.late, `Leave${from} by ${cells[table.latest]} at the latest.${then && !/^see\b/i.test(then) ? ` After that: ${then}.` : ""}`].filter(Boolean).join("\n");
      }
      return true;
    }
    if (table?.kind === "leave") {
      // "7:00 – 8:00 AM … Mahanandi darshan early tomorrow": when the group leaves, and what it changes.
      // Each time is a line of its own, every column under its own name
      const going = leaving.at(-1);
      if (going && (!cells[0] || /^\(/.test(cells[0]))) going.cells = going.cells.map((c, i) => [c, cells[i]].filter(Boolean).join(" "));
      else if (cur && said.length > 1 && /\d/.test(cells[0])) leaving.push({ cells });
      else {
        if (said.length) unused.push(said.join(", "));
        return true;
      }
      if (!cur) return true;
      const { names, foot } = table;
      cur.late = [lateBefore, ...leaving.map((l) => leaveLine(l.cells, names, foot))].filter(Boolean).join("\n");
      return true;
    }
    if (table?.kind === "other" || section === "skip") {
      unused.push(said.join(", "));
      return true;
    }
    const [when, ...rest] = table?.kind === "schedule" ? [cells[table.time], ...cells.filter((_, i) => i !== (table as { time: number }).time)] : cells;
    if (!rest[0] || !/\p{L}/u.test(rest[0]) || !when) return false;
    const h = whenCell(when, rest[0]);
    // "Leader\tAsha Rao" is no timetable
    if (over) {
      unused.push(said.join(", "));
      return true;
    }
    if (!h.head && !(when.length <= 40 && (table?.kind === "schedule" || cur?.stops.length))) return false;
    cur ??= startDay(null, null, "");
    if (h.head) last = addStop(cur, h.head);
    else cur.stops.push((last = untimed(rest[0], h.when)));
    rest.slice(1).forEach((c) => c && noteOn(last!, c));
    section = null;
    return true;
  };

  for (let { raw, line } of lines) {
    [beforeThat, before, now] = [before, now, line];
    if (!line) {
      if (section === "stay" || section === "late") section = null;
      table = null;
      continue;
    }
    let cells = raw.includes("\t") ? raw.split("\t").map((c) => c.replace(/\s+/g, " ").trim()) : [];
    // A map's label beside a list of the days: "Rameswaram    Day 5 · 27 January"
    const beside = !table && cells.length > 1 && !stopHead(cells[0]) ? cells.findIndex((c, i) => i > 0 && !!dayHead(c, c)) : -1;
    if (beside > 0) {
      raw = line = cells[beside];
      cells = [];
    }
    const dh = dayHead(raw, line);
    // A day that was told in full already, named again further down ("What if we leave late? Day 1 …")
    const told = dh ? days.find((d) => d.day === dh.n && d.stops.some((s) => !s.noTime)) : undefined;
    const again = !!told && (section === "skip" || (!!cur && days.indexOf(cur) > days.indexOf(told)));
    if (again) {
      cur = told!;
      last = null;
      over = true;
      if (section !== "late" && section !== "skip") section = null;
      if (line.length > 60) unused.push(line);
      if (!cells.length) continue;
    }

    if (cells.length > 1 && !(dh && !table)) {
      const head = /^(?:early |late )?(?:morning|noon|afternoon|evening|night)\b/i.test(cells[0]) ? null : headOf(cells);
      if (head) {
        table = head;
        rows = 0;
        // The line over a table is its name, not something the plan says
        const named = unused.at(-1) === before && !/[.!?]$/.test(before) ? unused.pop() : "";
        if (head.kind === "leave") {
          // "Reach / Leave at … / Srisailam": a narrow column's name is on the lines above and under the others
          if (named && /^\p{L}+$/u.test(named)) {
            head.foot = named;
            if (unused.at(-1) && unused.at(-1) === beforeThat && !/[.!?]$/.test(beforeThat)) unused.pop();
          }
          leaving = [];
          lateBefore = cur?.late ?? "";
        }
        if (section !== "skip" && head.kind !== "leave") section = null;
        continue;
      }
      if (row(cells)) continue;
    } else if (cells.length <= 1 && table && !(rows === 0 && line.length <= 24 && !/\d/.test(line) && !sectionOf(line) && !dh)) table = null;
    // The rest of a column's name, on a line of its own
    else if (cells.length <= 1 && table) {
      if (table.kind === "leave" && table.foot) table.foot = `${table.foot} ${line}`;
      continue;
    }

    if (dh && !again) {
      section = null;
      over = false;
      let rest = dh.rest.replace(/^[\s:.\-–—|·•,]+/, "");
      const found = findDate(rest, ref, true, order);
      if (found) rest = rest.replace(new RegExp(found.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
      rest = rest.replace(new RegExp(`\\b${WEEKDAY_RE}\\b`, "gi"), " ").trim();
      const head = stopHead(rest.replace(/^[\s:.\-–—|,)(]+/, ""));
      // A whole day in one paragraph: its first sentence names it, the rest is told on its stop
      const story = !head && rest.length > 120 ? trimEdges(rest).match(/^(.{3,110}?)[.:!]\s+(.{30,})$/s) : null;
      const name = story ? story[1] : rest;
      cur = startDay(dh.n, found?.date ?? null, head ? "" : tidyTitle(name), head ? "" : trimEdges(name));
      last = head ? addStop(cur, head) : null;
      lastRaw = raw;
      if (story) cur.loose.push({ text: story[2].trim(), after: null, at: 0 });
      continue;
    }

    const heading = sectionOf(line);
    if (heading && !(heading === "stay" && !cur) && !(heading === "notes" && !cur)) {
      section = heading === "schedule" ? null : heading;
      inBox = 0;
      continue;
    }
    if (section === "skip") {
      unused.push(line);
      continue;
    }
    // The same tables with their cells run together, as some phones copy them
    if (cur && FLAT_LEGS.test(line)) {
      section = "legs";
      continue;
    }
    if (cur && FLAT_DAY.test(line)) {
      table = { kind: "day", km: 0, time: 1, stay: 2 };
      continue;
    }
    if (cur && /^[\d.,]+\s*k\.?m\b/i.test(line)) {
      const m = line.match(/^[\d.,]+\s*k\.?m\b.*?(?:\d{1,2}\s*h(?:rs?)?(?:\s*\d{1,2}\s*min)?|\d{1,3}\s*min)\s+(\p{Lu}.{1,58})$/u);
      if (m) {
        cur.stay ||= m[1].trim();
        continue;
      }
    }

    const first = stopHead(line);
    // "Lunch at 1 pm": the clock is the time, and lunch is what it is
    const head = first && !(first.said && parseClock(first.rest)) ? first : null;
    const dateOnly = DATE_LINE_RE.test(line) && line.length <= 40 && !NOISE_RE.test(line) ? findDate(line, ref, true, order) : null;
    if (section && dateOnly && !tidyTitle(line.replace(new RegExp(dateOnly.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ").replace(new RegExp(`\\b${WEEKDAY_RE}\\b`, "gi"), " "))) section = null;
    if (section) {
      // A line of the timetable again: the box is over
      const timed = head && /^\d/.test(line) && !head.estimated && /^\p{Lu}/u.test(head.rest) && line.length <= 120;
      if (timed) section = null;
      else {
        inBox++;
        if (section === "stay") {
          if (inBox === 1 && line.length <= LIMITS.stay && !/[.;]/.test(line)) cur!.stay ||= tidyTitle(line);
          else cur!.stayNote = [cur!.stayNote, line].filter(Boolean).join(" ");
        } else if (section === "late" && cur && over && line.length < 60 && !/[.!?]$/.test(line)) unused.push(line);
        else if (section === "late" && cur) cur.late = [cur.late, line].filter(Boolean).join(" ");
        else if (section === "book") bookings.push(line);
        else if (section === "carry" && !/^important note\b/i.test(line)) carry.push(line);
        else if (section === "legs" && cur) {
          const m = line.match(/^(.+?)\s+~?(\d[\d,.]*)\s*(?:km)?\s+~?(\d{1,2}\s*h.*|\d{1,3}\s*min.*)$/i);
          if (m) {
            // "Hyderabad Srisailam": one name each, or the last drive's end is this one's start
            const before = cur.legs?.[cur.legs.length - 1]?.to ?? "";
            const [from, to] = before && m[1].startsWith(`${before} `) ? [before, m[1].slice(before.length + 1)] : [m[1].split(" ").slice(0, -1).join(" "), m[1].split(" ").at(-1)!];
            (cur.legs ??= []).push({ from, to, km: Number(m[2].replace(/,/g, "")), minutes: minutesSaid(m[3]), drive: true });
          } else unused.push(line);
        } else if (section === "notes" || section === "carry") {
          const words = line.replace(/^important note:\s*/i, "");
          if (cur && section === "notes") (cur.notes ??= []).push(words);
          else general.push(words);
        } else unused.push(line);
        continue;
      }
    }

    if (LINK_RE.test(line)) {
      if (last) noteOn(last, line);
      else if (cur?.loose.length) cur.loose.push({ text: line, after: null, at: cur.stops.length });
      else unused.push(line);
      continue;
    }
    if (isPhone(line)) {
      if (last && cur) noteOn(last, line);
      else if (cur?.loose.length) cur.loose.push({ text: line, after: null, at: cur.stops.length });
      else if (cur) (cur.notes ??= []).push(line);
      else general.push(line);
      continue;
    }

    if (head) {
      if (!cur && span?.fresh) cur = startDay(null, span.date, span.rest);
      cur ??= startDay(null, null, "");
      last = addStop(cur, head);
      lastRaw = raw;
      continue;
    }

    // "14 to 16 June 2027" over the whole plan: when it starts, not a day of its own
    if (!cur && !NOISE_RE.test(line)) {
      const dates = findDates(line, ref);
      if (dates) {
        span ??= { date: dates.date, rest: tidyTitle(line.toLowerCase().includes(dates.match) ? line.slice(0, line.toLowerCase().indexOf(dates.match)) + line.slice(line.toLowerCase().indexOf(dates.match) + dates.match.length) : ""), fresh: true };
        continue;
      }
    }
    if (span) span.fresh = false;

    const wd = line.match(WEEKDAY_HEAD_RE);
    if (wd && !findDate(line, ref, true, order)) {
      // Under a date it only says which day that is
      if (cur?.date && !cur.stops.length && !cur.loose.length) continue;
      const weekday = WEEK.indexOf(wd[1].slice(0, 3).toLowerCase());
      const prev: WorkDay | undefined = days[days.length - 1];
      cur = startDay(null, null, tidyTitle(wd[2] ?? ""));
      if (prev?.weekday !== undefined) cur.day = prev.day + ((weekday - prev.weekday + 7) % 7 || 7);
      cur.weekday = weekday;
      cur.auto = false;
      last = null;
      continue;
    }

    if (over && !head) {
      if (/[.!?]$/.test(line) && line.length > 60) general.push(line);
      else unused.push(line);
      continue;
    }

    // "Thursday, 18 December 2026" / "18 Dec – Varanasi" starts a day (or dates the current one)
    if (DATE_LINE_RE.test(line) && !NOISE_RE.test(line)) {
      const found = findDate(line, ref, true, order);
      if (found) {
        const rest = tidyTitle(line.replace(new RegExp(found.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ").replace(new RegExp(`\\b${WEEKDAY_RE}\\b`, "gi"), " "));
        if (rest.length <= 40) {
          if (cur && (!cur.date || cur.date === found.date) && !cur.stops.length) {
            cur.date = found.date;
            if (!cur.title) cur.title = cur.line = rest;
          } else cur = startDay(null, found.date, rest);
          last = null;
          continue;
        }
      }
    }

    const stay = line.match(STAY_RE);
    if (stay && cur) {
      // "AP Tourism's Haritha Hotel (near the bus stand; parking and meals available)": the name, and what is said of it
      const aside = stay[1].length > LIMITS.stay ? stay[1].match(/^([^(;]{3,60}?)\s*(?:\((.+)\)\.?|;\s*(.+))$/) : null;
      const [name, more] = aside ? [aside[1], aside[2] ?? aside[3]] : stay[1].length > LIMITS.stay ? [shorten(stay[1], LIMITS.stay), stay[1]] : [stay[1], ""];
      if (cur.stay) cur.stayNote = [cur.stayNote, stay[1]].filter(Boolean).join(" ");
      else cur.stay = tidyTitle(name);
      if (more) cur.stayNote = [cur.stayNote, more.charAt(0).toUpperCase() + more.slice(1)].filter(Boolean).join(" ");
      continue;
    }
    if (NOISE_RE.test(line) && line.length <= 240) {
      if (cur) unused.push(line);
      continue;
    }
    if (!cur) {
      if (HELLO_RE.test(line)) continue;
      if (!docTitle && line.length <= LIMITS.title && /\p{L}{3}/u.test(line)) docTitle = line;
      else unused.push(line);
      continue;
    }
    const when = whenLine(line);
    if (when) {
      last = untimed(when.rest, when.when);
      cur.stops.push(last);
      continue;
    }
    const tail = stopTail(line);
    if (tail) {
      last = addStop(cur, tail);
      lastRaw = raw;
      continue;
    }
    // "Godowlia market for bangles" under "11:45 Durga mandir" is the next place, not a note about the temple
    if (last && !last.noTime && line.length <= 45 && PLACE_WORD_RE.test(line) && !ABOUT_ABOVE_RE.test(line) && !/[.!?,;:]/.test(line) && /^(?!\p{Ll})/u.test(line) && indentOf(raw) <= indentOf(lastRaw) && bulleted(raw) === bulleted(lastRaw)) {
      last = untimed(line);
      cur.stops.push(last);
      continue;
    }
    // The day's own name again, under its date
    if (!cur.stops.length && cur.title && tidyTitle(line) === cur.title) continue;
    cur.loose.push({ text: line, after: last, at: cur.stops.length });
  }

  for (const d of days) {
    const anyClock = d.stops.some((s) => !s.noTime);
    // Lines with no time: stops of their own on a day with no clock times at all, or when they come
    // before the day's first stop; under a stop they are its notes.
    const before: DraftStop[][] = d.stops.map(() => []);
    before.push([]);
    const told: string[] = [];
    for (const { text: l, after, at } of d.loose) {
      if (!anyClock) {
        const above = before[at].at(-1) ?? d.stops[at - 1];
        if (above && (LINK_RE.test(l) || isPhone(l))) noteOn(above, l);
        else if (l.length <= 90) before[at].push(untimed(l));
        else if (above) noteOn(above, l);
        else told.push(l);
      } else if (!after) {
        if (!d.title && at === 0 && l.length <= (l === d.loose[0].text && !/[.!?]$/.test(l) ? 90 : 50)) d.title = d.line = tidyTitle(l);
        else if (l.length <= 60 && !/[.!?]$/.test(l)) before[at].push(untimed(l));
        else (d.notes ??= []).push(l);
      } else noteOn(after, l);
    }
    d.stops = before.flatMap((extra, i) => (i < d.stops.length ? [...extra, d.stops[i]] : extra));
    // A day the plan only names ("Day 5: Namche to Tengboche (3,860m) - 5 hrs") is one stop: that line
    if (!d.stops.length && d.line) d.stops.push(untimed(d.line));
    if (told.length && d.stops[0]) told.forEach((l) => (d.stops[0].note.length + l.length <= LIMITS.note ? noteOn(d.stops[0], l) : (d.notes ??= []).push(l)));
    else if (told.length) d.stops.push({ ...untimed(shorten(told[0].split(/[.!?]\s/)[0], LIMITS.place)), note: told.join(" ") });
    // A stop with no time sits right under the stop before it (or above the first timed one)
    let slot: string | null = null;
    for (const s of d.stops) {
      if (!s.noTime) slot = s.time;
      else s.time = slot ?? d.stops.find((x) => !x.noTime)?.time ?? DAY_START;
    }
  }

  // Dated days with no numbers: number them from their dates
  const dated = days.filter((d) => d.date);
  if (dated.length && days.every((d) => d.date)) {
    const first = parseISODate(days[0].date!);
    for (const d of days) d.day = diffDays(parseISODate(d.date!), first) + 1;
  } else if (!dated.length && days.length && span) days[0].date = toISODate(addDays(parseISODate(span.date), days[0].day - 1));
  if (days[0] && general.length) (days[0].notes ??= []).push(...general);

  // A line counts as left out only when its words are nowhere in what was read
  const whole = JSON.stringify([docTitle, days.map(({ loose: _l, ...d }) => d), bookings, carry]).toLowerCase();
  const lost = days.length ? unused.filter((l) => telling(l).length > 1 && telling(l).some((w) => !whole.includes(w))) : [];
  return normalizeDraft({ title: docTitle, days: days.map(({ loose: _loose, line: _line, auto: _auto, weekday: _wd, ...d }) => d), bookings, carry, unused: lost });
}

/** First draft day's date, counting back from the first dated day. */
export function draftStartDate(draft: ImportDraft): string | null {
  const first = draft.days[0];
  const dated = draft.days.find((d) => d.date);
  if (!first || !dated?.date) return null;
  return toISODate(addDays(parseISODate(dated.date), -(dated.day - first.day)));
}

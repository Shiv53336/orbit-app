import { addDays, diffDays, parseISODate, toISODate } from "../dates";
import { asciiDigits } from "../digits";
import { DAY_START, clockOf, minutesOfClock, normalizeDraft, parseClock, type DraftDay, type DraftStop, type ImportDraft, type TransportMode } from "./draft";
import { ABOUT_WORDS, AT_WORDS, DAYPART_NEEDS_DASH, DAYPART_WORDS, DAY_WORDS, DAY_WORDS_AFTER, EXACT_WORDS, MONTH_WORDS, OCLOCK_WORDS, TO_WORDS, WHEN_WORDS, WORD_END, anyOf } from "./words";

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

/** Year for a day/month with no year: the one that puts it closest after `ref` (allowing ~2 months back). */
function withYear(day: number, month: number, year: number | null, ref: string): string | null {
  const r = parseISODate(ref);
  let y = year ?? r.getFullYear();
  if (y < 100) y += 2000;
  const dt = new Date(y, month, day);
  if (dt.getMonth() !== month || dt.getDate() !== day) return null;
  if (year === null && diffDays(dt, r) < -60) dt.setFullYear(y + 1);
  return toISODate(dt);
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

/**
 * Finds a calendar date in a line: 2026-12-18, 18 Dec (2026), Dec 18th, 27 Dis 2026, 18/12(/2026).
 * `order` says how a date in figures is read when neither number is above 12 (see dateOrder).
 */
export function findDate(text: string, ref: string, allowNumeric = true, order: DateOrder = "dmy"): { date: string; match: string } | null {
  const s = text.toLowerCase();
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

const TIME_HEAD = /^(?:(?:at|by|around|approx\.?|~)\s*)?(\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\d{1,2}[:.]\d{2}(?:\s*(?:hrs?|hours))?|(?:[01]\d|2[0-3])[0-5]\d\s*(?:hrs?|hours))(?:\s*(?:-|–|—|to)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?|hrs?)?)?\b/i;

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
        ? worded || dash // "9h - Petit déjeuner" yes; "2h de marche" no
        : a.oclock || !!a.exact || !!a.part || (!!before && dash);
  if (!isClock) return null;
  const hour = hourIn(h, part, a.exact);
  const clock = hour === null ? null : hhmm(hour, min);
  const rest = afterSeparators(a.rest);
  if (!clock || !rest || !/\p{L}/u.test(rest)) return null;
  return { clock, bare: !worded && !hForm && !four, estimated: !!lead && ABOUT_RE.test(lead[1]), rest };
}

/** "07:15 AM - Flight …", "7.15pm: …", "0715 hrs Flight", "2.00 ptg - Ziarah", "14h30 Déjeuner", "Evening – Ganga Aarti" */
function stopHead(line: string): StopHead | null {
  const m = line.match(TIME_HEAD);
  if (m) {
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
    if (rest && /^[\s]*[:\-–—|]/.test(line.slice(p[0].length))) return { clock, bare: false, estimated: !exact, rest };
    if (rest && /^(?:at|visit|in)\b/i.test(rest)) {
      const place = rest.replace(/^(?:visit(?:ing)?(?: to)?|at|in)\s+/i, "");
      return { clock, bare: false, estimated: !exact, rest: place.charAt(0).toUpperCase() + place.slice(1) };
    }
  }
  return null;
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

export function detectMode(text: string): TransportMode {
  for (const [mode, re] of MODE_RULES) if (re.test(text)) return mode;
  return "stop";
}

/** "Assi Ghat Heritage Stay - Pre-booked cab • Check-in" → place + note */
function splitPlace(rest: string): { place: string; note: string } {
  const m = rest.match(/^(.+?)\s+(?:—|–|-|\||•)\s+(.+)$/);
  if (m && m[1].trim().split(/\s+/).length >= 2) return { place: m[1].trim(), note: m[2].trim() };
  return { place: rest, note: "" };
}

const STAY_RE = /^(?:stay|overnight(?: stay)?|night(?: halt| stay)?|hotel|accommodation)\s*(?:[:\-–—]|at\b|in\b)\s*(.+)$/i;
const NOISE_RE = /\b(?:booking date|booked on|issued|invoice|printed|generated|valid till|payment|terms|cancellation|inclusions?|exclusions?|gst|total cost|per person|contact|phone|email)\b/i;

/** "Day 1", "DAY 01 – Varanasi to Ayodhya (18 Dec)", "D2:", "Hari 3 - Madinah", "Jour 2", "दिन 4" */
const DAY_HEAD_RE = new RegExp(`^${anyOf(Object.values(DAY_WORDS).flat())}\\s*[-#.]?\\s*0?(\\d{1,2})(?!\\d)\\s*(.*)$`, "iu");
/** "1. Tag: Ankunft", "2e jour", "3er día": read before the line's own numbering is stripped */
const DAY_HEAD_AFTER_RE = new RegExp(`^\\W*0?(\\d{1,2})(?:\\.|er|re|e|ème|eme|º|ª|do|ro|to)\\s*${anyOf(Object.values(DAY_WORDS_AFTER).flat())}${WORD_END}\\s*(.*)$`, "iu");
const DATE_LINE_RE = new RegExp(`^(?:${WEEKDAY_RE}\\b|\\d{1,2}(?:st|nd|rd|th)?\\b|${MONTH_RE}\\b|\\d{4}-)`, "i");

function dayHead(raw: string, line: string): { n: number; rest: string } | null {
  const m = line.match(DAY_HEAD_RE) ?? raw.trim().match(DAY_HEAD_AFTER_RE);
  return m && !/^\s*(?:hrs?|hours|am|pm)\b/i.test(m[2]) ? { n: +m[1], rest: m[2] } : null;
}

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
}

/** A stop the plan gives no time for. Its slot in the day is filled in at the end (see below). */
function untimed(text: string, when = ""): DraftStop {
  const { place, note } = splitPlace(text);
  return { time: "", estimated: true, noTime: true, place, note: [when, note].filter(Boolean).join(" • "), mode: detectMode(text), mapQuery: destinationOf(place) };
}

/**
 * `ref` is the trip's first day and `end` its last: they fill in a missing year and help tell
 * day-first dates from month-first ones.
 */
export function parseItineraryText(text: string, ref: string, opts: { end?: string } = {}): ImportDraft {
  const days: WorkDay[] = [];
  let cur: WorkDay | null = null;
  let last: DraftStop | null = null;
  let docTitle = "";

  const lines = asciiDigits(text.normalize("NFC"))
    .split(/\r?\n/)
    .map((raw) => ({ raw, line: clean(raw) }))
    .filter((l) => l.line && l.line.length <= 240);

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
    const num = n ?? (prev ? prev.day + 1 : 1);
    const existing = n !== null ? days.find((d) => d.day === n) : undefined;
    if (existing) {
      if (!existing.date && date) existing.date = date;
      if (!existing.title && title) {
        existing.title = title;
        existing.line = line;
      }
      return existing;
    }
    const d: WorkDay = { day: num, date, title, line, stay: "", stops: [], loose: [] };
    days.push(d);
    return d;
  };

  const addStop = (day: WorkDay, h: StopHead) => {
    let clock = h.clock;
    const prev = [...day.stops].reverse().find((x) => !x.noTime);
    if (h.bare && prev) {
      const p = minutesOfClock(prev.time);
      const t = minutesOfClock(clock);
      if (t < p && t < 12 * 60 && t + 12 * 60 >= p) clock = clockOf(t + 12 * 60);
    }
    const { place, note } = splitPlace(h.rest);
    const s: DraftStop = { time: clock, estimated: h.estimated, place, note, mode: detectMode(h.rest), mapQuery: place };
    day.stops.push(s);
    return s;
  };

  for (const { raw, line } of lines) {
    const dh = dayHead(raw, line);
    if (dh) {
      let rest = dh.rest;
      const found = findDate(rest, ref, true, order);
      if (found) rest = rest.replace(new RegExp(found.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
      rest = rest.replace(new RegExp(`\\b${WEEKDAY_RE}\\b`, "gi"), " ").trim();
      const head = stopHead(rest.replace(/^[\s:.\-–—|,)(]+/, ""));
      cur = startDay(dh.n, found?.date ?? null, head ? "" : tidyTitle(rest), head ? "" : trimEdges(rest));
      last = head ? addStop(cur, head) : null;
      continue;
    }

    const head = stopHead(line);
    if (head) {
      cur ??= startDay(null, null, "");
      last = addStop(cur, head);
      continue;
    }

    // "Thursday, 18 December 2026" / "18 Dec – Varanasi" starts a day (or dates the current one)
    if (DATE_LINE_RE.test(line) && !NOISE_RE.test(line)) {
      const found = findDate(line, ref, true, order);
      if (found) {
        const rest = tidyTitle(line.replace(found.match, " ").replace(new RegExp(`\\b${WEEKDAY_RE}\\b`, "gi"), " "));
        if (rest.length <= 40) {
          if (cur && !cur.date && !cur.stops.length) {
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
      cur.stay ||= tidyTitle(stay[1]).slice(0, 60);
      continue;
    }
    if (NOISE_RE.test(line)) continue;
    if (!cur) {
      if (!docTitle && line.length <= 60 && /\p{L}{3}/u.test(line)) docTitle = line;
      continue;
    }
    const when = whenLine(line);
    if (when) {
      last = untimed(when.rest, when.when);
      cur.stops.push(last);
      continue;
    }
    cur.loose.push({ text: line, after: last, at: cur.stops.length });
  }

  for (const d of days) {
    const anyClock = d.stops.some((s) => !s.noTime);
    // Lines with no time: stops of their own on a day with no clock times at all, or when they come
    // before the day's first stop; under a stop they are its notes.
    const before: DraftStop[][] = d.stops.map(() => []);
    before.push([]);
    let made = 0;
    for (const { text: l, after, at } of d.loose) {
      if (!anyClock) {
        if (l.length <= 90 && made++ < 8) before[at].push(untimed(l));
      } else if (!after) {
        if (!d.title && l.length <= 50) d.title = d.line = tidyTitle(l);
        else if (l.length <= 60 && !/[.!?]$/.test(l)) before[at].push(untimed(l));
      } else if (after.note.length < 100) after.note = [after.note, l].filter(Boolean).join(" • ").slice(0, 140);
    }
    d.stops = before.flatMap((extra, i) => (i < d.stops.length ? [...extra, d.stops[i]] : extra));
    // A day the plan only names ("Day 5: Namche to Tengboche (3,860m) - 5 hrs") is one stop: that line
    if (!d.stops.length && d.line) d.stops.push(untimed(d.line));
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
  }

  return normalizeDraft({ title: docTitle, days: days.map(({ loose: _loose, line: _line, ...d }) => d) });
}

/** First draft day's date, counting back from the first dated day. */
export function draftStartDate(draft: ImportDraft): string | null {
  const first = draft.days[0];
  const dated = draft.days.find((d) => d.date);
  if (!first || !dated?.date) return null;
  return toISODate(addDays(parseISODate(dated.date), -(dated.day - first.day)));
}

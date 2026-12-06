import { addDays, diffDays, parseISODate, toISODate } from "../dates";
import { clockOf, minutesOfClock, normalizeDraft, parseClock, type DraftDay, type DraftStop, type ImportDraft, type TransportMode } from "./draft";

/**
 * The offline reader: turns structured plans ("Day 1 (Dec 18):" / "07:15 AM - Flight …",
 * WhatsApp messages, text PDFs with day-wise lists) into a draft without the network.
 * Free-form brochures and scanned PDFs are Gemini's job (see gemini.ts).
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY_RE = "(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|sday|urday)?";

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

/** Finds a calendar date in a line: 2026-12-18, 18 Dec (2026), Dec 18th, 18/12(/2026). */
export function findDate(text: string, ref: string, allowNumeric = true): { date: string; match: string } | null {
  const s = text.toLowerCase();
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
  if (allowNumeric) {
    m = s.match(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/);
    if (m && +m[2] >= 1 && +m[2] <= 12) {
      const d = withYear(+m[1], +m[2] - 1, m[3] ? +m[3] : null, ref);
      if (d) return { date: d, match: m[0] };
    }
  }
  return null;
}

/** Drop bullets, numbering and leading emoji; collapse spaces. */
function clean(line: string): string {
  return line
    .replace(/[​-‏﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:\d{1,2}[.)]\s+(?=\D))/, "")
    .replace(/^[^\p{L}\p{N}(]+/u, "")
    .replace(/[*_~]+/g, "")
    .trim();
}

function tidyTitle(t: string): string {
  const s = t
    .replace(/^[\s:.\-–—|,)(]+|[\s:.\-–—|,(]+$/g, "")
    .replace(/\(\s*\)/g, "")
    .trim();
  // "Varanasi to Ayodhya" → "Varanasi → Ayodhya"
  return /^[\p{Lu}][\p{L} .'-]{1,30}( to [\p{Lu}][\p{L} .'-]{1,30})+$/u.test(s) ? s.replace(/ to /g, " → ") : s;
}

const PART_OF_DAY: [RegExp, string][] = [
  [/^early morning\b/i, "06:00"],
  [/^(?:morning|breakfast)\b/i, "09:00"],
  [/^(?:forenoon|before noon|late morning)\b/i, "10:30"],
  [/^(?:noon|lunch|midday)\b/i, "13:00"],
  [/^afternoon\b/i, "15:00"],
  [/^sunset\b/i, "17:30"],
  [/^evening\b/i, "18:00"],
  [/^dinner\b/i, "20:00"],
  [/^late night\b/i, "23:00"],
  [/^night\b/i, "21:00"],
];

const TIME_HEAD = /^(?:(?:at|by|around|approx\.?|~)\s*)?(\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\d{1,2}[:.]\d{2}(?:\s*(?:hrs?|hours))?|(?:[01]\d|2[0-3])[0-5]\d\s*(?:hrs?|hours))(?:\s*(?:-|–|—|to)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?|hrs?)?)?\b/i;

interface StopHead {
  clock: string;
  /** "7:15" with no AM/PM: may need +12h to keep the day in order */
  bare: boolean;
  estimated: boolean;
  rest: string;
}

/** "07:15 AM - Flight …", "7.15pm: …", "0715 hrs Flight", "Evening – Ganga Aarti" */
function stopHead(line: string): StopHead | null {
  const m = line.match(TIME_HEAD);
  if (m) {
    const raw = m[1];
    const clock = parseClock(raw);
    const rest = line.slice(m[0].length).replace(/^[\s:.\-–—|•>)]+/, "").trim();
    if (clock && rest && /\p{L}/u.test(rest)) {
      return { clock, bare: !/[ap]\.?m/i.test(raw) && !/h/i.test(raw), estimated: /^(?:around|approx|~)/i.test(line), rest };
    }
  }
  for (const [re, clock] of PART_OF_DAY) {
    const p = line.match(re);
    if (!p) continue;
    const rest = line.slice(p[0].length).replace(/^[\s:.\-–—|•>)]+/, "").trim();
    // "Evening: Ganga Aarti" yes; "Evening walk on the ghats" is a stop called that
    if (rest && /^[\s]*[:\-–—|]/.test(line.slice(p[0].length))) return { clock, bare: false, estimated: true, rest };
    if (rest && /^(?:at|visit|in)\b/i.test(rest)) {
      const place = rest.replace(/^(?:visit(?:ing)?(?: to)?|at|in)\s+/i, "");
      return { clock, bare: false, estimated: true, rest: place.charAt(0).toUpperCase() + place.slice(1) };
    }
  }
  return null;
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

interface WorkDay extends DraftDay {
  loose: { text: string; after: DraftStop | null }[];
}

export function parseItineraryText(text: string, ref: string): ImportDraft {
  const days: WorkDay[] = [];
  let cur: WorkDay | null = null;
  let last: DraftStop | null = null;
  let docTitle = "";

  const startDay = (n: number | null, date: string | null, title: string): WorkDay => {
    const prev = days[days.length - 1];
    const num = n ?? (prev ? prev.day + 1 : 1);
    const existing = n !== null ? days.find((d) => d.day === n) : undefined;
    if (existing) {
      if (!existing.date && date) existing.date = date;
      if (!existing.title && title) existing.title = title;
      return existing;
    }
    const d: WorkDay = { day: num, date, title, stay: "", stops: [], loose: [] };
    days.push(d);
    return d;
  };

  const addStop = (day: WorkDay, h: StopHead) => {
    let clock = h.clock;
    const prev = day.stops[day.stops.length - 1];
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

  for (const rawLine of text.split(/\r?\n/)) {
    const line = clean(rawLine);
    if (!line || line.length > 240) continue;

    // "Day 1", "DAY 01 – Varanasi to Ayodhya (18 Dec)", "D2:"
    const dh = line.match(/^(?:day|d)\s*[-#.]?\s*0?(\d{1,2})(?!\d)\s*(.*)$/i);
    if (dh && !/^\s*(?:hrs?|hours|am|pm)\b/i.test(dh[2])) {
      let rest = dh[2];
      const found = findDate(rest, ref);
      if (found) rest = rest.replace(new RegExp(found.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
      rest = rest.replace(new RegExp(`\\b${WEEKDAY_RE}\\b`, "gi"), " ").trim();
      const head = stopHead(rest.replace(/^[\s:.\-–—|,)(]+/, ""));
      cur = startDay(+dh[1], found?.date ?? null, head ? "" : tidyTitle(rest));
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
    if (new RegExp(`^(?:${WEEKDAY_RE}\\b|\\d{1,2}(?:st|nd|rd|th)?\\b|${MONTH_RE}\\b|\\d{4}-)`, "i").test(line) && !NOISE_RE.test(line)) {
      const found = findDate(line, ref);
      if (found) {
        const rest = tidyTitle(line.replace(found.match, " ").replace(new RegExp(`\\b${WEEKDAY_RE}\\b`, "gi"), " "));
        if (rest.length <= 40) {
          if (cur && !cur.date && !cur.stops.length) {
            cur.date = found.date;
            if (!cur.title) cur.title = rest;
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
    cur.loose.push({ text: line, after: last });
  }

  // Untimed lines: notes for the stop above them, or — on a day with no times at all — the stops themselves.
  for (const d of days) {
    if (!d.stops.length) {
      let t = 9 * 60;
      for (const { text: l } of d.loose) {
        if (l.length > 90 || d.stops.length >= 8) continue;
        const { place, note } = splitPlace(l);
        d.stops.push({ time: clockOf(t), estimated: true, place, note, mode: detectMode(l), mapQuery: place });
        t = Math.min(t + 120, 21 * 60);
      }
    } else {
      for (const { text: l, after } of d.loose) {
        if (!after) {
          if (!d.title && l.length <= 50) d.title = tidyTitle(l);
          continue;
        }
        if (after.note.length < 100) after.note = [after.note, l].filter(Boolean).join(" • ").slice(0, 140);
      }
    }
  }

  // Dated days with no numbers: number them from their dates
  const dated = days.filter((d) => d.date);
  if (dated.length && days.every((d) => d.date)) {
    const first = parseISODate(days[0].date!);
    for (const d of days) d.day = diffDays(parseISODate(d.date!), first) + 1;
  }

  return normalizeDraft({ title: docTitle, days: days.map(({ loose: _loose, ...d }) => d) });
}

/** First draft day's date, counting back from the first dated day. */
export function draftStartDate(draft: ImportDraft): string | null {
  const first = draft.days[0];
  const dated = draft.days.find((d) => d.date);
  if (!first || !dated?.date) return null;
  return toISODate(addDays(parseISODate(dated.date), -(dated.day - first.day)));
}

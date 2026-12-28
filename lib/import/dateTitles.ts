import { asciiDigits } from "../digits";
import type { ImportDraft } from "./draft";
import { MONTH_WORDS } from "./words";

/**
 * Dates written as titles in an itinerary ("5th January", "Tue 5 Jan 2024"). The trip shows its own dates beside
 * every day, and an itinerary used again next year has the old ones: a title that is only a date goes, and a date
 * at the edge of a title ("5 Jan 2024: Old Goa") is taken off it.
 */

const EN_MONTH = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/;
const WEEKDAY = /^(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)$/;
const OTHER_MONTHS = new Set(MONTH_WORDS.flat());
/** Small words between the parts of a date: "5 to 8 January", "5 de mayo" */
const BETWEEN = /^(?:to|till|until|and|of|the|de|du|del|date|dated)$/;
/** Left over in front of a date that was taken off: "Goa from 5 Jan 2024" */
const BEFORE = /[\s,]+(?:from|on|in|for)$/i;
/** 05/01/2024, 5.1.24, 2024-01-05, 5/1 */
const FIGURES = /^\s*(?:\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{4}[/.-]\d{1,2}[/.-]\d{1,2}|\d{1,2}\/\d{1,2})\s*$/;
const GAP = /[\s,.\-–—/|()[\]:;•·'’]+/u;

interface Seen {
  /** Every word belongs to a date */
  only: boolean;
  english: boolean;
  weekday: boolean;
  year: boolean;
}

function look(text: string): Seen {
  const plain = asciiDigits(text).toLowerCase();
  const seen: Seen = { only: false, english: false, weekday: false, year: false };
  if (FIGURES.test(plain)) return { ...seen, only: true, year: /\d{4}/.test(plain) };
  let month = false;
  let number = false;
  for (const w of plain.split(GAP).filter(Boolean)) {
    if (/^\d{1,2}(?:st|nd|rd|th|er|º)?$/.test(w)) number = true;
    else if (/^(?:19|20)\d{2}$/.test(w)) number = seen.year = true;
    else if (EN_MONTH.test(w)) month = seen.english = true;
    else if (OTHER_MONTHS.has(w)) month = true;
    else if (WEEKDAY.test(w)) seen.weekday = true;
    else if (!BETWEEN.test(w)) return seen;
  }
  return { ...seen, only: (month && number) || (seen.weekday && !number) };
}

const DAY_LABEL = /^day\s*\d+$/i;

/** "5th January", "Tue, 5 Jan 2024", "5 to 8 Jan", "05/01/2024", "Day 2 (6 Jan)", "Sunday" */
export function isOnlyDate(title: string): boolean {
  const t = title.trim();
  if (!t || DAY_LABEL.test(t)) return false;
  return look(t).only || look(t.replace(/^day\s*\d+\b/i, "")).only;
}

/** The title without a date at its start or its end; "" when there is nothing else in it. */
export function withoutDate(title: string): string {
  const t = title.trim();
  if (!t || DAY_LABEL.test(t)) return t;
  if (isOnlyDate(t)) return "";
  // The parts that a colon, a dash, a comma or a bracket sets apart
  const parts: { from: number; to: number; text: string }[] = [];
  const cut = /\s*[:|•·()[\]]\s*|\s+[-–—]+\s+|,\s+/gu;
  let at = 0;
  for (const m of t.matchAll(cut)) {
    if (m.index > at) parts.push({ from: at, to: m.index, text: t.slice(at, m.index) });
    at = m.index + m[0].length;
  }
  if (at < t.length) parts.push({ from: at, to: t.length, text: t.slice(at) });
  let first = 0;
  let last = parts.length - 1;
  while (last > first && isOnlyDate(parts[last].text)) last--;
  const lead = parts.findIndex((p) => !isOnlyDate(p.text) && !DAY_LABEL.test(p.text));
  // "Day 1" at the front goes only along with a date
  if (lead > 0 && parts.slice(0, lead).some((p) => isOnlyDate(p.text))) first = lead;
  let out = first === 0 && last === parts.length - 1 ? t : t.slice(parts[first].from, parts[last].to);
  if ((out.match(/\(/g) ?? []).length > (out.match(/\)/g) ?? []).length) out += ")";

  // Nothing between the words and the date: "Goa trip 5 Jan 2024". Streets and squares are named after days too
  // ("Avenida 5 de Mayo"), so it has to have a year, or an English month
  const words = [...out.matchAll(/\S+/g)];
  for (let i = 1; i < words.length; i++) {
    const s = look(out.slice(words[i].index));
    if (s.only && (s.year || s.english)) {
      out = out.slice(0, words[i].index).trim().replace(BEFORE, "");
      break;
    }
  }
  for (let i = words.length - 1; i > 0; i--) {
    const end = words[i].index;
    if (end >= out.length) continue;
    const s = look(out.slice(0, end));
    if (s.only && s.year) {
      out = out.slice(end);
      break;
    }
  }
  return out.replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/gu, "");
}

/** The draft with no dates in its name and its day titles. The days keep the dates they were read with. */
export function withoutDateTitles(draft: ImportDraft): ImportDraft {
  return {
    ...draft,
    title: withoutDate(draft.title),
    days: draft.days.map((d) => {
      const title = withoutDate(d.title);
      const titleEn = d.titleEn ? withoutDate(d.titleEn) : "";
      const { titleEn: _old, ...rest } = d;
      return { ...rest, title, ...(title && titleEn ? { titleEn } : {}) };
    }),
  };
}

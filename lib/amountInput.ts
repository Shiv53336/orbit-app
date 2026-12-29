/**
 * Thousands marks in the amount box while someone types: 1200 shows as "1,200", "1.200" or "1 200", the way the
 * person's own region writes it.
 *
 * What was typed (`raw`) is kept apart from what is shown, and only `raw` is ever read as money (lib/money.ts
 * readAmount), so a mark Orbit added can't be taken for one the person meant. Marks are added only to plain
 * figures, with at most the region's own decimal mark in them. As soon as someone types a mark of their own
 * ("12,50", "8.900", "1,45,000") the box shows exactly what they typed.
 *
 * Pure: no storage, and no browser API beyond Intl.
 */
import { amountChars, numberStyle } from "./money";
import type { CurrencyCode } from "./types";

export interface AmountMarks {
  /** What the region puts between units and hundredths */
  decimal: "." | ",";
  /** Whole figures with the region's marks: "123456" to "1,23,456" */
  group: (digits: string) => string;
}

/** `currency`: rupees are grouped in lakhs here as everywhere else (lib/money.ts numberStyle), so the box and the button agree. */
export function amountMarks(language: string | undefined = typeof navigator === "undefined" ? undefined : navigator.language, currency?: CurrencyCode): AmountMarks {
  if (currency && language) language = numberStyle(currency, language);
  let nf: Intl.NumberFormat;
  try {
    // Figures as 0 to 9 everywhere: that is what the box keeps (lib/digits.ts)
    nf = new Intl.NumberFormat(language, { numberingSystem: "latn", maximumFractionDigits: 1 });
  } catch {
    nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  }
  const decimal = nf.formatToParts(1.5).find((p) => p.type === "decimal")?.value === "," ? "," : ".";
  return { decimal, group: (digits) => nf.format(BigInt(digits)) };
}

/** A saved amount as the person would type it: 120050 is "1200.50", or "1200,50" where the comma is the decimal mark. */
export function rawAmount(minor: number, marks: AmountMarks): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2).replace(".", marks.decimal);
}

/** Plain figures, with at most the region's decimal mark and two figures after it. "007" is left as it is. */
function plain(raw: string, marks: AmountMarks): RegExpMatchArray | null {
  const m = raw.match(/^(0|[1-9]\d*)(?:([.,])(\d{0,2}))?$/);
  return m && (!m[2] || m[2] === marks.decimal) ? m : null;
}

/** What the box shows for what was typed. */
export function shownAmount(raw: string, marks: AmountMarks): string {
  const m = plain(raw, marks);
  return m ? marks.group(m[1]) + (m[2] ?? "") + (m[3] ?? "") : raw;
}

/** What to read as money. In a region that writes 12,50 for twelve and a half, that is not a guess, so there is nothing to ask about. */
export function readableAmount(raw: string, marks: AmountMarks): string {
  return plain(raw, marks) ? raw.replace(",", ".") : raw;
}

export interface Typed {
  raw: string;
  /** Where the caret goes, counted in what the box shows */
  caret: number;
}

/**
 * What was typed after a change to the box. `before` is what had been typed, `value` what the box holds now,
 * `caret` where the caret is in it, `all` whether everything was selected (typed over or pasted over),
 * `forward` whether the Delete key took the character after the caret.
 */
export function typeAmount(before: string, value: string, marks: AmountMarks, { caret = value.length, all = false, forward = false }: { caret?: number; all?: boolean; forward?: boolean } = {}): Typed {
  const shown = shownAmount(before, marks);
  // No mark of Orbit's in the box, or all of it replaced: it holds what the person typed, and nothing else
  if (shown === before || all) {
    const raw = amountChars(value);
    return place(raw, amountChars(value.slice(0, caret)).length, marks);
  }
  // The part that changed, between what stayed at the front and at the end
  let a = 0;
  while (a < value.length && a < shown.length && value[a] === shown[a]) a++;
  let z = 0;
  while (z < value.length - a && z < shown.length - a && value[value.length - 1 - z] === shown[shown.length - 1 - z]) z++;
  const own = (s: string) => [...s].filter((c) => /\d/.test(c) || c === marks.decimal).join("");
  let front = own(shown.slice(0, a));
  let end = own(shown.slice(shown.length - z));
  const typed = value.slice(a, value.length - z);
  // Only Orbit's mark was taken away: the person meant the figure beside it
  if (!typed && value.length < shown.length && front + end === before) {
    if (forward) end = end.slice(1);
    else front = front.slice(0, -1);
  }
  const raw = amountChars(front + typed + end);
  return place(raw, amountChars(front + typed).length, marks);
}

/** The caret after the same figure in the box as in what was typed. */
function place(raw: string, at: number, marks: AmountMarks): Typed {
  const shown = shownAmount(raw, marks);
  if (shown === raw) return { raw, caret: Math.min(at, raw.length) };
  let i = 0;
  for (let n = 0; i < shown.length && n < at; i++) if (/\d/.test(shown[i]) || shown[i] === marks.decimal) n++;
  return { raw, caret: i };
}

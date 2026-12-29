/**
 * The parts of a plan that are not its list of stops: its tables (drives, opening hours, when to leave at the
 * latest) and its boxes (night stay, if you leave late, remember, book in advance, carry with you). Only words
 * that head such parts are here; parse.ts reads what stands under them.
 */
export type Section = "schedule" | "legs" | "places" | "stay" | "late" | "notes" | "book" | "carry" | "skip";

const HEADINGS: [Section, RegExp][] = [
  ["schedule", /^(?:(?:detailed|day'?s|daily|full|tour|trip) )?(?:schedule|itinerary|programme|program|timetable)$/i],
  ["legs", /^(?:driving|drive|road|route) (?:legs?|distances?|times?|chart)$|^distances?(?: (?:and|&) (?:driving )?times?)?$/i],
  ["places", /^(?:temple|place|sight|visitor|visiting|darshan|attraction)s? (?:information|info|details|timings?|hours)$|^(?:opening|visiting) (?:hours|times)$|^timings$/i],
  ["stay", /^(?:night stay|overnight(?: stay)?|night halt|stay|accommodation|hotel|where (?:you|we) (?:stay|sleep))$/i],
  ["late", /^(?:if (?:you|we)(?:['’]re| are)?(?: (?:leave|start|run|running|get))? late|running late|leaving late|what if (?:we|you|i)\b.*\b(?:leave|late|start|delay(?:ed)?)\b.*)$/i],
  ["notes", /^(?:remember|important(?: notes?| information| points?)?|please note|notes?|good to know|keep in mind|things to (?:remember|know)|warnings?|cautions?|tips?|reminders?|advice)$/i],
  ["book", /^(?:(?:to |things to |what to )?book(?: in advance| ahead| early| now)?|(?:advance|pending) bookings?|bookings?(?: needed| to make| required| list)?)$/i],
  ["carry", /^(?:(?:things to |what to |to )?(?:carry|pack|bring)(?: with you| along| list)?|packing(?: list)?)$/i],
  ["skip", /^(?:analysis|summary|overview|inclusions?|exclusions?|(?:what['’]s |what is )?(?:not )?included|excluded|terms(?: (?:and|&) conditions)?|cancellation(?: policy)?|payment(?: terms| schedule| policy)?|costs?|price|pricing|package cost|total cost)$/i],
];

/** The part a line heads, or null: "Remember", "Driving legs (TomTom)", "Carry with you:" */
export function sectionOf(line: string): Section | null {
  if (line.length > 60) return null;
  const s = line.replace(/\([^)]*\)/g, " ").replace(/[\s:.?–—-]+$/u, "").replace(/\s+/g, " ").trim();
  return HEADINGS.find(([, re]) => re.test(s))?.[0] ?? null;
}

/** What a table is about, from the words over its columns, with the columns that matter */
export type TableHead =
  | { kind: "legs"; from: number; to: number; km: number; time: number; drive: boolean }
  | { kind: "places"; name: number; hours: number }
  | { kind: "latest"; day: number; from: number; latest: number; after: number }
  | { kind: "day"; km: number; time: number; stay: number }
  | { kind: "leave"; names: string[]; foot?: string }
  | { kind: "days"; date: number; km: number; stay: number }
  | { kind: "schedule"; time: number; what: number }
  | { kind: "other" };

const col = (cells: string[], re: RegExp) => cells.findIndex((c) => re.test(c));

/** The head of a table, when this row is one: every cell is a short label, none a figure. */
export function headOf(cells: string[]): TableHead | null {
  if (cells.length < 2 || cells.some((c) => c.length > 40 || /\d/.test(c)) || cells.filter(Boolean).length < 2) return null;
  const from = col(cells, /^(?:from|start|departure)$/i);
  const to = col(cells, /^(?:to|end|destination|arrival)$/i);
  const km = col(cells, /\bk\.?m\.?s?\b|^distance|\bmiles?\b/i);
  const time = col(cells, /^(?:driving|drive|travel|duration)\b|^time$/i);
  const latest = col(cells, /\blatest\b/i);
  const day = col(cells, /^(?:day|date)s?$/i);
  const hours = col(cells, /\b(?:hours|timings?|open(?:ing)?)\b/i);
  const stay = col(cells, /^(?:night|overnight)(?: stay| halt)?$|^stay$|^hotel$/i);
  if (from >= 0 && to >= 0 && (km >= 0 || time >= 0)) return { kind: "legs", from, to, km, time, drive: cells.some((c) => /^driv/i.test(c)) };
  if (/^(?:leave|leaving|depart|departure|start)(?: at| time)?$/i.test(cells[0]) && cells.length >= 3) return { kind: "leave", names: cells };
  if (latest >= 0 && day >= 0) return { kind: "latest", day, from, latest, after: cells.findIndex((c, i) => i > latest && !!c) };
  if (hours > 0 && !/^(?:time|hours?)$/i.test(cells[0])) return { kind: "places", name: 0, hours };
  if (day === 0 && (km >= 0 || stay >= 0) && cells.length >= 3) return { kind: "days", date: 0, km, stay };
  if (day < 0 && km >= 0 && (stay >= 0 || time >= 0) && from < 0) return { kind: "day", km, time, stay };
  const when = col(cells, /^(?:time|timings?|when|hours?|hrs?)$/i);
  if (when === 0) return { kind: "schedule", time: 0, what: 1 };
  return cells.length >= 3 ? { kind: "other" } : null;
}

/** "4 h 50 min", "~45 min", "6h", "1:35 h" in minutes; 0 when there is none */
export function minutesSaid(text: string): number {
  const a = text.match(/(\d{1,2})\s*h(?:(?:ou)?rs?)?\.?\s*(?:(\d{1,2})\s*(?:m(?:in(?:ute)?s?)?)?\b)?|(\d{1,3})\s*m(?:in(?:ute)?s?)?\b/i);
  return a ? (a[3] ? +a[3] : +(a[1] ?? 0) * 60 + +(a[2] ?? 0)) : 0;
}

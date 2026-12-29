import type { ImportDraft } from "./draft";
import { addFacts, fitFacts } from "./facts";
import { parseItineraryText } from "./parse";

/** Longer than this and an older server hands the AI only the first part of the text (lib/import/gemini.ts MAX_TEXT) */
const AI_SEES = 60_000;

/** The reader on the phone: the plan's days and stops, with what its tables say put on them. */
export const readText = (text: string, ref: string, opts: { end?: string } = {}): ImportDraft => fitFacts(parseItineraryText(text, ref, opts));

/**
 * What the AI read, with everything the phone found in the same text that the AI left out: km, hours, prices,
 * warnings, lists. `text` is empty for photos and scans: then the AI's own words are all there is.
 */
export function withText(ai: ImportDraft, text: string, ref: string, opts: { end?: string } = {}): ImportDraft {
  const own = fitFacts(ai);
  if (!text) return own;
  const local = readText(text, ref, opts);
  const out = addFacts(own, local);
  if (text.length <= AI_SEES || !out.days.length) return out;
  // The last days of a very long plan, which the AI never saw
  const last = out.days[out.days.length - 1];
  const rest = local.days.filter((d) => (d.date && last.date ? d.date > last.date : d.day > last.day) && d.stops.length);
  return { ...out, days: [...out.days, ...rest] };
}

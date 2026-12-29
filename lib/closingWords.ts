import { fmtTime } from "./dates";

/** A stop's closing time stands beside its own. Nothing else on the stop should say it again, and nothing else should be taken for it. */

/** A tag that gives the closing time itself ("⏰ Closes 5:00 PM"). "Closes Mondays" says something else, and stays. */
export const saysClosingTime = (text: string): boolean => /^(?:⏰\s*)?closes\b[^\d]{0,12}\d/i.test(text);

const CLOSES = /\b(?:clos(?:es?|ed|ing)|shuts?|until|till?|last (?:entry|admission|darshan))\b/i;

/** Whether the note already tells people that the place closes at this time. "Gate opens 11:00 AM" doesn't say it closes at 1:00 PM. */
export function closingSaid(note: string, closesAt: string): boolean {
  const clock = fmtTime(closesAt).replace(/\s?[AP]M$/, "");
  return CLOSES.test(note) && new RegExp(`(?<![\\d:.])${clock}(?!\\d)`).test(note);
}

import type { InfoSection } from "./types";

/**
 * "Good to know", as the agency edits it: which parts can be saved, which one lacks its heading, and whether closing
 * would lose something. Pure.
 */

/** The parts as they are saved: trimmed, and without the ones that say nothing. */
export function tidyInfo(sections: InfoSection[]): InfoSection[] {
  return sections.map((s) => ({ ...s, title: s.title.trim(), text: s.text.trim() })).filter((s) => s.text);
}

/** The first part with points and no heading: travellers would not know what it is about, so it can't be saved yet. */
export const headless = (sections: InfoSection[]): InfoSection | undefined => tidyInfo(sections).find((s) => !s.title);

/** Whether what travellers would read has changed. An empty part added or taken away changes nothing. */
export function infoChanged(before: InfoSection[], now: InfoSection[]): boolean {
  const key = (list: InfoSection[]) => JSON.stringify(tidyInfo(list).map((s) => [s.id, s.title, s.text]));
  return key(before) !== key(now);
}

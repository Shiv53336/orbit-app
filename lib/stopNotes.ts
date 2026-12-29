/** Words for the Plan's Notes: which notes are worth a card there, and what the stop under one is called. */

const NUMBER = "\\d+(?:[.,]\\d+)*";
/** "39 km", "about 2 h 30 min", "120-130 km" */
const AMOUNT = `(?:about|around|approx\\.?|~|≈)?\\s*${NUMBER}(?:\\s*(?:-|–|to)\\s*${NUMBER})?\\s*(?:km|kms|kilomet(?:er|re)s?|mi|miles?|m|met(?:er|re)s?|h|hrs?|hours?|mins?|minutes?)\\b\\.?`;
/** "NH44", "NH 765", "SH-5", "A1", "I-95" */
const ROAD = "(?:via\\s+)?(?:NH|SH|AH|MDR|US|I|M|A|E|B|N|D|R)[\\s-]?\\d{1,4}[A-Z]?\\b";
const ONLY_THE_WAY = new RegExp(`^(?:(?:${AMOUNT}|${ROAD}|drive|by car|by road|via|and)[\\s,;·|/+&().-]*)+$`, "i");

/** False for no note, and for one that only says how far the drive is or which road it takes: that is on the Plan already. */
export const tellsSomething = (note: string | undefined): boolean => !!note?.trim() && !ONLY_THE_WAY.test(note.trim());

/**
 * A stop's name for the line under its note: the part before a dash, a comma or a bracket ("Sarnath, Dhamek Stupa" is
 * "Sarnath"). A bracket it starts with goes, and the comma in "5,000 steps" is not the end of a name.
 */
export function stopName(place: string): string {
  const rest = place.trim().replace(/^[([][^)\]]*[)\]]\s*/, "");
  return (rest || place).split(/\s[—–-]\s|,(?!\d)|[([]/)[0].trim() || place.trim();
}

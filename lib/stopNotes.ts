/** Words for the Plan's Notes: which notes are worth a card there, and what the stop under one is called. */

const NUMBER = "\\d+(?:[.,]\\d+)*";
/** "39 km", "about 2 h 30 min", "120-130 km" */
const AMOUNT = `(?:about|around|approx\\.?|~|≈)?\\s*${NUMBER}(?:\\s*(?:-|–|to)\\s*${NUMBER})?\\s*(?:km|kms|kilomet(?:er|re)s?|mi|miles?|m|met(?:er|re)s?|h|hrs?|hours?|mins?|minutes?)\\b\\.?`;
/** "NH44", "NH 765", "SH-5", "A1", "I-95" */
const ROAD = "(?:via\\s+)?(?:NH|SH|AH|MDR|US|I|M|A|E|B|N|D|R)[\\s-]?\\d{1,4}[A-Z]?\\b";
const ONLY_THE_WAY = new RegExp(`^(?:(?:${AMOUNT}|${ROAD}|drive|by car|by road|via|and)[\\s,;·|/+&().-]*)+$`, "i");

/** Hours alone ("1 to 1.5 hours") are how long a visit takes, which is worth knowing: hours count as the way only beside a distance, a road or a drive */
const HOURS_ONLY = new RegExp(`^(?:(?:about|around|approx\\.?|~|≈)?\\s*${NUMBER}(?:\\s*(?:-|–|to)\\s*${NUMBER})?\\s*(?:h|hrs?|hours?|m|mins?|minutes?)\\b\\.?\\s*)+$`, "i");

/** False for no note, and for one that only says how far the drive is or which road it takes: that is on the Plan already. */
export const tellsSomething = (note: string | undefined): boolean => {
  const said = note?.trim();
  return !!said && (HOURS_ONLY.test(said) || !ONLY_THE_WAY.test(said));
};

/**
 * A stop's name for the line under its note: the part before a dash, a comma or a bracket ("Sarnath, Dhamek Stupa" is
 * "Sarnath"). A bracket it starts with goes, and the comma in "5,000 steps" is not the end of a name.
 */
export function stopName(place: string): string {
  const rest = place.trim().replace(/^[([][^)\]]*[)\]]\s*/, "");
  return (rest || place).split(/\s[—–-]\s|,(?!\d)|[([]/)[0].trim() || place.trim();
}

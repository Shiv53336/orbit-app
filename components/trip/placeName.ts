/**
 * A stop's place in a few words, for tiles, chips and map labels:
 *   "Leave Hyderabad"                        -> "Hyderabad"
 *   "Mannanur checkpost"                     -> "Mannanur"
 *   "Srisailam — Mallikarjuna Jyotirlinga"   -> "Srisailam"
 *   "Check out at Hotel Haritha Srisailam"   -> "Hotel Haritha Srisailam"
 *   "Visit Mahanandi Temple - parking"       -> "Mahanandi Temple"
 *   "Mahanandi Check-in & Darshan"           -> "Mahanandi"
 *   "Trek to Namche Bazaar (3,440m)"         -> "Namche Bazaar"
 *   "Sakshi Ganapati"                        -> "Sakshi Ganapati"
 * It picks a shorter name; it never cuts one with "…". Callers let it wrap to two lines.
 */
const LEAD =
  /^(?:(?:leave|leaving|depart(?:ure)?|departing|start|starting|arrive|arrival|arriving|reach|reaching|visit|visiting|drive|head|go|return|back|halt|stop|check[\s-]?in|check[\s-]?out|checkout|checkin)\b(?:\s+(?:at|in|to|from|of|for))?)[:\s—–-]*/i;
/** "Trek to Namche Bazaar": the place, not the way there */
const TRAVEL = /^(?:trek|hike|walk|climb|fly|flight|train|bus|ferry|boat)\s+to\s+/i;
/** Words that name the spot at a place rather than the place: "Mannanur checkpost", "… - parking" */
const TAIL =
  /\s+(?:forest\s+)?(?:check[\s-]?post|checkpoint|parking(?:\s+lot)?|toll(?:\s+plaza|\s+gate)?|gate|check[\s-]?in|check[\s-]?out|darshan|night\s+stay|stay|halt|stop)$/i;

export function shortPlace(place: string): string {
  const full = place.trim();
  let p = full.replace(TRAVEL, "").replace(LEAD, "").replace(/^(?:at|in|to|from)\s+/i, "");
  // The place before a spaced dash, a comma or a bracket: "Srisailam — Mallikarjuna…", "Goa Airport (GOI)"
  p = p.split(/\s[—–-]\s|\s[—–]|[—–]\s|,|\(|:/)[0].trim();
  // "Mahanandi Check-in & Darshan": drop what is done there, then the spot words at the end
  p = p.replace(/\s*&.*$/, (m) => (/(check|darshan|stay|lunch|dinner|breakfast|tea)/i.test(m) ? "" : m)).trim();
  for (let i = 0; i < 3 && TAIL.test(p); i++) p = p.replace(TAIL, "").trim();
  // Still long: the first of two places ("Mallikarjuna Swamy and Bhramaramba Devi"), then the first three words
  if (p.length > 24) p = p.split(/\s+(?:and|&|\/|with|via)\s+/i)[0].trim();
  if (p.length > 24) p = p.split(/\s+/).slice(0, 3).join(" ");
  if (!p) return full;
  return p.charAt(0).toUpperCase() + p.slice(1);
}

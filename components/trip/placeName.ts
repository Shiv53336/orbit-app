/**
 * A stop's place in a few words, for tiles, chips and map labels:
 *   "Leave Hyderabad"                        -> "Hyderabad"
 *   "Mannanur checkpost"                     -> "Mannanur"
 *   "Srisailam — Mallikarjuna Jyotirlinga"   -> "Srisailam"
 *   "Check out at Hotel Haritha Srisailam"   -> "Hotel Haritha Srisailam"
 *   "Visit Mahanandi Temple - parking"       -> "Mahanandi Temple"
 *   "Mahanandi Check-in & Darshan"           -> "Mahanandi"
 *   "Mahanandeeswara morning darshan"        -> "Mahanandeeswara"
 *   "Trek to Namche Bazaar (3,440m)"         -> "Namche Bazaar"
 *   "Srirangam → Thanjavur → Rameswaram"     -> "Rameswaram"
 *   "India Gate", "Church of the Holy Sepulchre", "Sakshi Ganapati" stay as they are
 * It picks a shorter name; it never cuts one with "…". Callers let it wrap to two lines.
 */
const LEAD =
  /^(?:(?:leave|leaving|depart(?:ure)?|departing|start|starting|arrive|arrival|arriving|reach|reaching|visit|visiting|drive|head|go|return|back|halt|stop|check[\s-]?in|check[\s-]?out|checkout|checkin)\b(?:\s+(?:at|in|to|from|of|for))?)[:\s—–-]*/i;
/** "Trek to Namche Bazaar": the place, not the way there */
const TRAVEL = /^(?:trek|hike|walk|climb|fly|flight|train|bus|ferry|boat)\s+to\s+/i;
/** Words that name the spot at a place rather than the place: "Mannanur checkpost", "… - parking" */
const TAIL =
  /\s+(?:forest\s+)?(?:check[\s-]?post|checkpoint|parking(?:\s+lot)?|toll(?:\s+plaza|\s+gate)?|check[\s-]?in|check[\s-]?out|darshan|night\s+stay|stay|halt|stop)$/i;

/** "Mannanur forest gate", "Taj Main Gate" are spots at a place; India Gate and the Golden Gate are the place */
const GATE = /\s+(?:(?:[Ff]orest|[Ee]ntry|[Ee]ntrance|[Mm]ain|[Tt]oll)\s+[Gg]ate|gate)$/;
/** "9:15 Before the crowd builds", "09.30 am: Darshan" */
const CLOCK = /^\d{1,2}[:.]\d{2}(?:\s*[ap]\.?m\.?)?(?=\s|[-–—:,])[\s:,–—-]*/i;

/** Words a name can't end on: "Temple of the" */
const SMALL = /^(?:of|the|a|an|and|at|in|on|to|for|de|la|le|du)$/i;

export function shortPlace(place: string, max = 24): string {
  const full = place.trim();
  // A route is named after the place it goes to, where its pin is
  const goal = full.split(/→|➔|->|=>/).at(-1)!.trim() || full;
  let p = (goal.replace(CLOCK, "") || goal).replace(TRAVEL, "").replace(LEAD, "").replace(/^(?:at|in|to|from)\s+/i, "");
  // The place before a spaced dash, a comma or a bracket: "Srisailam — Mallikarjuna…", "Goa Airport (GOI)"
  p = p.split(/\s[—–-]\s|\s[—–]|[—–]\s|,|\(|:(?!\d)/)[0].trim();
  // "Mahanandi Check-in & Darshan": drop what is done there, then the spot words at the end
  p = p.replace(/\s*&.*$/, (m) => (/(check|darshan|stay|lunch|dinner|breakfast|tea)/i.test(m) ? "" : m)).trim();
  for (let i = 0; i < 3 && (TAIL.test(p) || GATE.test(p)); i++) p = p.replace(TAIL, "").replace(GATE, "").replace(/\s+(?:early\s+|late\s+)?(?:morning|evening)$/i, "").trim();
  // Still long: the first of two places ("Mallikarjuna Swamy and Bhramaramba Devi"), then the first three words
  if (p.length > max) p = p.split(/\s+(?:and|&|\/|with|via)\s+/i)[0].trim();
  if (p.length > max) {
    const words = p.split(/\s+/);
    let n = 3;
    while (n < words.length && SMALL.test(words[n - 1])) n++;
    // One more word is not worth cutting a name for: "Church of the Holy Sepulchre"
    if (words.length > n + 1 || p.length > max + 10) p = words.slice(0, n).join(" ");
  }
  if (!p) return full;
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/** On the way to somewhere: "Leave for Mahanandi", "Drive to Goa", "Flight to Delhi", "To Madurai", "Tea stop on the way" */
const ON_THE_WAY = /\bon the way\b|^to\s+\S|^(?:leave|leaving|depart(?:ure)?|departing|start|starting|set\s+off|head(?:ing)?|proceed(?:ing)?|drive|driving|go(?:ing)?|return(?:ing)?|back|travel(?:l?ing)?|transfer|trek|hike|walk|climb|fly|flight|train|bus|ferry|boat|taxi|cab|auto)\b.*?\s(?:for|to|towards?)\s+(?=\S)/i;
/** Words for what is done or when, not where: a name made only of these is no place */
const NO_PLACE =
  /^(?:(?:after|before|early|late|by|at|in|on|to|the|a|an|and|of|for|with|then|our|your|own|some|check[\s-]?(?:in|out)s?|checkin|checkout|breakfast|brunch|lunch|dinner|supper|tea|coffee|snacks?|meals?|food|sleep|rest|relax(?:ation)?|nap|wake(?:[\s-]?up)?|get|up|ready|fresh(?:en)?(?:[\s-]?up)?|pack(?:ing)?|unpack|bags?|free|leisure|time|break|halt|stop|start|end|leave|leaving|depart(?:ure)?|arriv(?:e|al)|reach|return|drive|travel|journey|trip|day|morning|noon|afternoon|evening|night|midnight|overnight|stay|shopping|rituals?|bath|darshan|aarti|puja|pooja|temple\s+visit|sightseeing|sunrise|sunset|slot|queue|buffer|tbd)\b[\s,&+/()-]*)+$/i;
const MEAL_AT = /^(?:(?:early|late|morning|evening)\s+)?(?:breakfast|brunch|lunch|dinner|supper|tea|coffee|snacks?|darshan|aarti|puja|pooja|rest|halt|stop|night\s+stay|stay)\s+(?:at|in|near)\s+(?:the\s+)?/i;

/** The stop is the way to the next place, not a place */
export const onTheWay = (place: string): boolean => ON_THE_WAY.test(place.trim());

/**
 * The words a photo taken at this stop is signed with: the place it was taken at, or nothing. On the way ("Leave for
 * Mahanandi") nobody is there yet, and "After breakfast", "Sleep early" and "Check-in" are no places.
 */
export function photoPlace(place: string): string {
  const full = place.trim();
  if (onTheWay(full)) return "";
  // "After breakfast" is what "Leave after breakfast" is left with
  const at = shortPlace(full.split(";")[0].replace(MEAL_AT, "").replace(/^in the queue for\s+/i, ""), 40)
    .replace(/^(?:after|before)\s+.*$/i, "")
    .replace(/\s+(?:early\s+|late\s+)?(?:morning|evening|night)$/i, "");
  return !at || NO_PLACE.test(at) ? "" : at;
}

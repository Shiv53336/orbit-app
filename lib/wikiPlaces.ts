import { haversineKm } from "./geo";
import { plain } from "./photoSearch";
import { stopKind } from "./silhouette";
import type { LatLng } from "./types";

/**
 * Places from Wikipedia (free, no key), as facts: where a place is, and what there is to see around it with a line
 * about each. No picture is ever asked for: every place is shown with one of Orbit's own drawings (lib/silhouette.ts).
 *
 * An article only counts when it is about a place: it must carry map coordinates, and for a stop they must be near
 * the stop's own pin. That keeps "Lunch" or "Check in" from finding some other place.
 */

const API = "https://en.wikipedia.org/w/api.php";

export interface WikiPlace {
  /** The article's title, e.g. "Kashi Vishwanath Temple" */
  title: string;
  /** Where the article says the place is */
  at: LatLng;
}

/** A place worth seeing near a destination, for the "pick your places" list */
export interface Sight {
  title: string;
  /** One line about it ("Hindu temple in Varanasi, India"); "" when Wikipedia has none */
  about: string;
  at: LatLng;
}

/** How far an article's coordinates may be from the pin that is known */
export const NEAR_KM = 30;

interface WikiPage {
  pageid?: number;
  title?: string;
  index?: number;
  coordinates?: { lat?: number; lon?: number }[];
  description?: string;
  /** Daily views for the last few days; a day can be null */
  pageviews?: Record<string, number | null>;
}

const params = (o: Record<string, string>) => new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...o }).toString();

/** Words that describe what the group does at a stop, not where it is. */
const NOISE = /\b(?:darshan|check-?in|check-?out|visit|tour|sightseeing|morning|evening|sunrise|sunset|private|special|ride|stay|night|halt|walk|leave|reach|arrive|depart|drive|lunch|dinner|breakfast|tea|stop|trip|yatra|vacation|holiday|holidays|weekend|getaway|with|friends|family|gang|squad|and|the|to|in|at|of|our|my|days?|nights?)\b/gi;

/**
 * What to search for, most specific first: the name as written, then its parts
 * without activity words ("Kashi Vishwanath Darshan (Gate 4)" → "Kashi Vishwanath",
 * "Night stay · Asifabad" → "Asifabad", "Goa with friends 2027" → "Goa").
 */
export function placeQueries(name: string): string[] {
  const base = name.replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
  const parts = base
    .split(/\s[—–→-]\s|,|•|\||·|→/)
    .map((part) => part.replace(/\d+/g, " ").replace(NOISE, " ").replace(/[^\p{L}\p{M}\s'.-]/gu, " ").replace(/\s+/g, " ").trim())
    .filter((part) => part.length >= 3);
  return [...new Set([base, ...parts.slice(0, 2)].filter((q) => q.length >= 3))];
}

/** What people leave off a place's name: "Phi Phi" is the Phi Phi Islands, "Himachal" is Himachal Pradesh */
const LEFT_OFF =
  /^(?:\s(?:the|and|of|city|town|old town|state|province|region|district|county|islands?|isles?|archipelago|atoll|peninsula|coast|bay|gulf|valley|hills?|mountains?|range|plateau|desert|forest|river|lake|falls|waterfalls?|beach|national|park|wildlife|sanctuary|reserve|fort|palace|temple|monastery|pradesh|de janeiro))+$/;

/** An article's name without what only tells it from others: "Cork (city)", "Par, Cornwall" */
const bareTitle = (title: string) => title.replace(/\s*\(.*\)\s*$/, "").split(",")[0];

/**
 * The article's name only begins with what was typed ("Sint" and Sint Maarten), or has it in the part that says where
 * it is ("Philipsburg, Sint Maarten"): most likely half a name, and no reason to pin the trip there.
 */
export function halfName(typed: string, title: string): boolean {
  const q = plain(typed);
  const name = plain(bareTitle(title));
  if (!q || name === q) return false;
  if (name.startsWith(q)) return !LEFT_OFF.test(name.slice(q.length));
  return !name.includes(q) && ` ${plain(title).replace(/[(),]/g, " ")} `.includes(` ${q} `);
}

/**
 * The first search result that is a place. With `near`, the article must sit within `withinKm` of it. Without, nothing
 * but the name says where it is: when the first place has only half of `typed` right, one that has all of it counts, or none.
 */
export function pickPage(pages: WikiPage[], near?: LatLng | null, withinKm = NEAR_KM, typed = ""): WikiPlace | null {
  const places = [...pages]
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .flatMap((p) => {
      const at = placeAt(p);
      return p.title && at && !(near && haversineKm(near, at) > withinKm) ? [{ title: p.title, at }] : [];
    });
  const [first] = places;
  if (!first || near || !halfName(typed, first.title)) return first ?? null;
  return places.find((p) => plain(p.title).startsWith(plain(typed)) && !halfName(typed, p.title)) ?? null;
}

function placeAt(p: WikiPage): LatLng | null {
  const c = p.coordinates?.[0];
  return typeof c?.lat === "number" && typeof c?.lon === "number" ? { lat: c.lat, lng: c.lon } : null;
}

/** Plain text from a value that may be HTML ("<i>Hindu</i> temple"). */
export function plainText(html: unknown, max = 80): string {
  if (typeof html !== "string") return "";
  const t = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}

async function getJson(query: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(`${API}?${query}`, { signal });
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  return res.json();
}

/** Looks a place up on Wikipedia. Null when nothing fits; throws when the lookup itself fails. */
export async function fetchPlace(name: string, near?: LatLng | null, withinKm = NEAR_KM, signal?: AbortSignal): Promise<WikiPlace | null> {
  for (const q of placeQueries(name)) {
    const found = (await getJson(params({ action: "query", generator: "search", gsrsearch: q, gsrlimit: "5", gsrnamespace: "0", prop: "coordinates", colimit: "5", coprimary: "primary" }), signal)) as { query?: { pages?: WikiPage[] } };
    const place = pickPage(found.query?.pages ?? [], near, withinKm, q);
    if (place) return place;
  }
  return null;
}

// ---------- places to see near a destination ----------

/** Wikipedia's nearby search reaches 10 km at most */
const SIGHT_RADIUS_M = 10_000;
/** The well-known places of a big city spread wider than that: the search for those reaches this far */
const KNOWN_RADIUS_KM = 20;
export const MAX_SIGHTS = 24;

/** Where people live, study, work or change trains: real places, but not what a visitor ticks. Read in a name, and in what a line says it is */
const EVERYDAY =
  /\b(?:district|division|subdivision|tehsil|taluka?|constituency|municipal|corporation|ward|suburb|neighbou?rhood|locality|human settlement|census town|village|railway|metro|station|airport|bus stand|school|college|university|institute|hospital|company|bank|newspaper|election|stadium|expressway|highway|motorway|rail transit)\b/;
/** Where somebody lives, or did: a hotel for the night, never a sight. "Apartment building" is one */
const A_HOME = /^(?:[\p{L}-]+ ){0,3}?(?<!(?:salt|mud|tidal) )(?:apartment|flat)$/u;
/** "Town in Bavaria", "Capital and largest city of France", from the start of the line: a hotel "in the city centre" is a hotel */
const A_TOWN = /^(?:(?!(?:in|of|on|at|near|from|to|by|for)\b)[^\s,;:(]+ )*(?:(?:town|city) in\b|(?<!old )town of\b|capital of\b|(?:largest|most populous) city of\b)/;
/** Ruins are a sight also when they were a city: "Ancient city in Jordan", "Pre-Columbian Maya city in Mexico" */
const OLD_CITY = /^(?:[\p{L}-]+ ){0,2}?(?:ancient|pre-columbian|pre-hispanic|prehistoric|neolithic|bronze age|ruined|abandoned|ghost)(?: [\p{L}-]+){0,2} (?:city|town|capital|settlement)(?![\p{L}-])/iu;

/**
 * "Country in South Asia", "Mandal in Andhra Pradesh": an area on the map, not a place in it. Read from the start of the
 * line, because a temple "in Tirupati district" is still a temple.
 */
const AN_AREA = /^(?:(?!(?:in|of|on|at|near|from|to|by|the)\b)[\p{L}-]+ ){0,3}?(?:country|sovereign state|state|nation|province|region|mandal|mandalam|territory|continent|subcontinent|county|prefecture|governorate|municipality|commune|parish|canton|oblast|voivodeship|borough|arrondissement|administrative division|panchayat|metropolis|megacity|settlement)(?: (?:in|of|on|and|comprising|located)\b|$)/iu;
const AREA_NAME = /\b(?:mandal|mandalam|taluka?|tehsil|urban area|metropolitan area)$/i;

/** A train one takes for the ride itself, up a mountain or back in time */
const A_RIDE_BY_TRAIN = /\b(?:funicular|rack|cog|cable|toy|narrow[- ]gauge|heritage|scenic|mountain|miniature) (?:railway|railroad|train)$/;
/** The few stations and stadiums that people come to see for themselves, by name. All others are for a train or a match */
const FAMOUS =
  /^(?:grand central terminal|st pancras (?:railway station|international)|chhatrapati shivaji (?:maharaj )?terminus|antwerpen-centraal(?: railway station)?|antwerp central station|sao bento (?:railway )?station|allianz arena|camp nou|santiago bernabeu(?: stadium)?|san siro|wembley stadium|old trafford|anfield|maracana(?: stadium)?|panathenaic stadium|beijing national stadium|olympiastadion \((?:munich|berlin)\)|melbourne cricket ground|eden gardens|narendra modi stadium|fenway park|wrigley field|battersea power station)$/;

/** Things that happen, or happened, as the thing a name or a line is about: "1974 aviation accident", "Battle of Plassey" */
const HAPPENS =
  /(?:^|\s)(?:accident|incident|disaster|catastrophe|tragedy|crash|crashes|collision|derailment|hijacking|shootdown|sinking|capsizing|collapse|stampede|crush|explosion|blast|eruption|earthquake|tsunami|flood|flooding|cyclone|typhoon|hurricane|tornado|storm|landslide|mudslide|avalanche|drought|famine|epidemic|pandemic|outbreak|(?:\d{4}|great|nightclub|building|hotel|factory|theat(?:er|re)|cinema|train|hospital|school|church|cathedral|temple|palace|forest|wild|bush|house|mall) ?fire|wildfire|conflagration|bombing|shooting|stabbing|massacre|reprisal|genocide|pogrom|lynching|murder|homicide|killing|manslaughter|suicide|assassination|execution|beheading|kidnapping|abduction|disappearance|robbery|heist|theft|arson|rape|assault|attack|(?:murder|criminal|crime|court|legal|rape|kidnapping) case|crime|scandal|trial|tribunal|riot|clashe?|unrest|protest|demonstration|uprising|rebellion|revolt|mutiny|insurrection|coup|coup d['’]etat|putsch|(?:coup|assassination|escape|bomb) (?:attempt|plot)|revolution|war|battle|siege|raid|skirmish|conflict|invasion|conquest|event|festival|carnival|marathon|tournament|championship|competition|conference|grand prix|(?:olympic|asian|commonwealth|national|beach) games|deaths?)s?$/;
/** The same, but only in the line about it: as a part of a name these are places too ("Mill Race") */
const HAPPENS_IN_LINE = /(?:^|\s)(?:(?<!(?:mill|tidal|tide|head|tail) )race|fair|parade|march|strike|concert|campaign|meeting|convention|inquisition|(?:air|auto|motor|trade) show|(?:political|social|protest|resistance|independence|religious|reform) movement|(?:military|special|police|rescue|covert) operation|^\d{4}\b.* (?:operation|attempt|expedition|exhibition|exposition|blockade|occupation|conquest|annexation|hostage-taking|treaty|agreement|speech|transportation|photograph|sack|aftermath|destruction|confrontation|liberali[sz]ation))s?$/;
/** A summit is a meeting only when it says whose, or in which year: else it is the top of a mountain */
const MEETING = /(?:^(?:19|20)\d\d (?!m\b|met|f(?:t|eet)\b)(?:.* )?|\b(?:g ?\d+|nato|eu|asean|brics|saarc|apec|leaders'?|political|diplomatic|economic|international|peace|climate|earth) (?:.* )?)summit$/;
/** "Fall of Saigon" */
const HAPPENED_TO = /^(?:the )?(?:fall|capture|liberation|sack|burning|annexation) of\b/;
/** A flight or a ship that is known for how it ended */
const LOST = /\b(?:crashed|derailed|capsized|sank|hijacked|shot down)\b/;
/** What is put up, or kept, where something happened: people do go and see it */
const REMEMBERS = /\b(?:memorial|monument|museum|battlefield|cenotaph|cemetery|graves?|ossuary|bunker|historic(?:al)? (?:site|park|place)|military park|visitor cent(?:er|re)|wreck|shipwreck|dive site)\b/;
/** A feast that comes back every year belongs to its town, and people travel for it: "Annual festival held at Ajmer" */
const FEAST = /(?:^|\s)(?:festival|fest|carnival|mela|(?<!(?:world'?s?|world’s|trade) )fair|parade|(?:annual|yearly|monthly|weekly|nightly|seasonal) (?:(?!sport|multi|auto|motor|trade)[\p{L}-]+ )?event)s?$/u;
/** One that was held once, or went wrong */
const ONCE = /\b\d{4}\b|\b(?:former|failed|cancell?ed|defunct|fraudulent)\b/;
/** Said anywhere in what it is, not only as its last word: "Mass killing perpetrated by the SS" */
const DEADLY = /\b(?:massacres?|(?:mass|police) (?:killing|murder|shooting)s?|executions?|genocide|pogrom|lynching|conflagration|war crimes?)\b/;
/** A name that ends so is never a place, whatever building the line speaks of: "1993 World Trade Center bombing | Truck bomb below the tower" */
const DEADLY_NAME = /(?:^|\s)(?:massacre|killing|murder|assassination|execution|lynching|pogrom|genocide|bombing|shooting|stabbing|disaster|trial|tribunal|great(?: [\p{L}-]+)? fire)s?$/u;
/** Where the first few words of a name or a line end, and with them what it is: "Terrorist attack | in India", "Memorial | for the victims of the bombing" */
const AFTER_IT = /[,;:(–—]|\s(?:in|of|on|at|near|by|for|from|to|over|off|under|during|between|against|after|before|following|with|and|or|as|that|which|who|where|when|is|was|involving|causing|caused|committed|carried|held|based|dedicated|devoted|owned|killing(?! (?:of|in|at|by|near)\b)|commemorating|marking|honou?ring|located|established|founded|built|formed|designed|created|aboard)\b/;
const itself = (text: string) => text.split(AFTER_IT)[0].trim();
/** The line about a place in small letters, with "1139–1910" and "US–Japan" as one word */
const lineOf = (about: string) => plain(about).replace(/(\S)[–—](?=\S)/g, "$1-").replace(/(\d) [–—] (?=\d)/g, "$1-");
/** Everything the line says it is: "Museum and research institution in Oslo" is a museum, and a research institution */
const allOf = (about: string) =>
  itself(lineOf(about).replace(/,? (?:and|or|&) |\/|, (?=\p{L}+(?: \p{L}+){0,3}(?: and| or|, | (?:in|of|at|on|for)\b|$))/gu, " & "))
    .split(" & ")
    .map((part) => part.trim())
    .filter(Boolean);

/** What nobody doubts one can go to, as the last word of a name or of what a line says it is */
const GO_TO =
  /(?:^|[\s-])(?:museum|gallery|library|temple|shrine|church|cathedral|basilica|chapel|mosque|synagogue|monastery|abbey|gurdwara|dargah|mausoleum|tomb|cemetery|memorial|monument|statue|sculpture|palace|castle|fort|fortress|citadel|mansion|villa|residence|building|skyscraper|complex|tower|bridge|gate|arch|square|street|avenue|road|promenade|plaza|piazza|park|gardens?|zoo|aquarium|theat(?:er|re)|cinema|arena|venue|hall|market|mall|bazaar|(?:department|book|flagship|grocery|toy) ?stores?|shop|shopping cent(?:er|re)|restaurant|cafe|bar|pub|hotel|resort|brewery|winery|distillery|vineyard|mountain|peak|hill|volcano|glacier|valley|canyon|gorge|cave|lake|river|waterfalls?|falls|spring|beach|bay|island|cliff|rock|reef|forest|reserve|sanctuary|lighthouse|pier|ghat|stepwell|ruins?|site|landmark|attraction|ride|coaster|wheel|carousel|water ?slide|trail)s?$/;
const canGoTo = (parts: string[]) => parts.some((part) => GO_TO.test(part));

/** Of those, what is a sight whatever it belongs to: a railway bridge, a school's museum, a municipal garden. An office skyscraper or a school building is not */
const SURE =
  /(?:^|[\s-])(?:museum|gallery|temple|shrine|church|cathedral|basilica|chapel|mosque|synagogue|monastery|abbey|gurdwara|dargah|mausoleum|tomb|cemetery|memorial|monument|statue|palace|castle|fort|fortress|citadel|tower|(?<!(?:highway|motorway|expressway) )bridge|gate|park|gardens?|zoo|aquarium|theat(?:er|re)|opera house|market|bazaar|book ?(?:store|shop)|mountain|peak|hill|volcano|glacier|valley|canyon|gorge|cave|lake|river|waterfalls?|falls|beach|cliff|forest|sanctuary|lighthouse|stepwell|ruins?|elevator|lift|(?:historic(?:al)?|archa?eological|heritage) site)s?$/;
/** "Building at Pace University" */
const PART_OF_A_SCHOOL = /^building at .*\b(?:university|college|school|hospital)\b/;
/** Towns that Alexander founded and nobody has found since: their articles have a pin all the same */
const NEVER_FOUND = /^alexandria (?:hyphasis|bucephal\w+|nicaea|on the indus)$/;
/** "Planned skyscraper in Manhattan": nothing stands there yet */
const NOT_BUILT = /^(?:planned|proposed|unbuilt|cancell?ed)\b/;
/** The part of a line where a bridge says what it joins, and an airport whom it serves */
const JOINS = /\s(?:connecting|linking|joining|crossing|spanning|serving)\b.*$/;

/**
 * An everyday place, by what it is and not by where it is: the Jerónimos Monastery is a "building in Lisbon District"
 * and no district. The first thing a line says counts most: "Museum and research institute" is a museum, "Island and
 * village" one lives on. A name with such a word ("Bank of England") is one too, unless the line says better.
 */
function isEveryday(title: string, about = ""): boolean {
  const name = plain(title);
  if (FAMOUS.test(name)) return false;
  const parts = allOf(about).map((part) => part.replace(JOINS, ""));
  if (A_TOWN.test(lineOf(about)) || PART_OF_A_SCHOOL.test(lineOf(about)) || NEVER_FOUND.test(name) || NOT_BUILT.test(lineOf(about)) || parts.some((part) => A_HOME.test(part))) return true;
  if ([...parts, name].some((x) => A_RIDE_BY_TRAIN.test(x)) && !/\b(?:former|defunct|closed|disused)\b/.test(lineOf(about))) return false;
  if (SURE.test(parts[0] ?? "")) return false;
  return parts.some((part) => EVERYDAY.test(part)) || (EVERYDAY.test(name) && !SURE.test(name));
}

/**
 * Something that happened there, not a place to go to. Its article has a pin on the map like any other: a plane crash
 * of 1974 was the first sight of Bali. The line about it says so best ("1974 aviation accident"), then its name, unless
 * the line says that it is a place: the Cyclone is a roller coaster. The memorial, the museum, the battlefield and the
 * feast of every year stay.
 */
export function isEvent(title: string, about = ""): boolean {
  const line = lineOf(about).replace(/^(?:an? |the |\d{4}(?:-\d+)? )?(?:series|string|wave|set|pair|part|one) of (?:the |an? )?/, "");
  const name = plain(title);
  const what = itself(line);
  if (FEAST.test(what || itself(name)) && !ONCE.test(what) && !ONCE.test(name)) return false;
  if (HAPPENS.test(what) || HAPPENS_IN_LINE.test(what) || MEETING.test(what) || what === "end" || (DEADLY_NAME.test(itself(name)) && !REMEMBERS.test(what))) return true;
  if (REMEMBERS.test(what) || REMEMBERS.test(name) || canGoTo(allOf(about))) return false;
  return (LOST.test(line) && !REMEMBERS.test(line)) || DEADLY.test(what) || HAPPENS.test(itself(name)) || MEETING.test(itself(name)) || HAPPENED_TO.test(name) || /^\d{4}\b|\bflight \d+/.test(name);
}

/** Those who are somewhere, but are no place: armies, parties, governments, states of the past, firms, clubs, orders, people */
const WHO = new RegExp(
  `(?:^|[\\s-])(?:${[
    // Armies and police
    "militia|army|armed forces?|(?:warfare|military|executive|legislative) branch|command|naval force|(?:paramilitary|armed|political|youth) wing|(?:paramilitary|military|armed|terrorist|militant|insurgent|rebel) (?:group|unit|force|formation)|(?:police|gendarmerie|security|air|defen[cs]e|task|volunteer) force|paramilitary|navy|regiment|battalion|brigade|corps|squadron|police|gendarmerie",
    // Parties, governments, courts and offices
    "(?<!beach |all-night |street |dance )party|trust|government|parliament|legislature|(?:lower|upper) house|senate|(?:national|state|legislative|constituent|general|regional) assembly|(?:city|town|regional|national|state|revolutionary|security|research|library|arts|sports|religious) council|cabinet|ministry|agency|directorate|commission|committee|authority|department|jurisdiction|(?:high|highest|supreme|judicial|constitutional|appellate|commercial|federal|international)[ -]court|(?:patent|statistics|statistical) office|(?:regulatory|governing|government|legislative|judicial|police|advisory|professional) body|regulator|(?:intelligence|security|secret|radio|police|civil) service",
    // States of the past. Vatican City is a "city-state", and one can go there
    "(?<!city[ -])state|(?<!united )kingdom|empire|(?<!czech |dominican |african |irish )republic|sultanate|(?:grand )?duchy|principality|khanate|caliphate|emirate|regime|monarchy|dynasty|rulers|period|era|continuation|territories|confederation|confederacy|(?:economic|political|customs) union|(?:military|political|defen[cs]e) alliance|protectorate|viceroyalty|(?:crown|british|french|portuguese|spanish|dutch|german|danish|former) colony|zamindari estate|(?:\\d{4}|former|historical|unrecogni[sz]ed) country|regierungsbezirk",
    // Firms
    "manufacturer|retailer|(?:hotel|retail|restaurant|supermarket|store|food|coffee|cafe|coffeehouse|cinema|gym) chain|brand|conglomerate|corporation|enterprise|firm|airlines?|flag carrier|(?:bus|coach|tram|train|telecom|telecommunications) operator|broadcaster|publisher|start-?up|(?:fashion|publishing|design|couture) house|(?:design|architecture|animation) studio|(?:television|tv|radio|broadcasting|news) (?:network|channel)|(?:internet|web) portal|website|search engine|(?:social networking|streaming) service|record label|(?:watch|car|shoe|toy|clothing|perfume|jewel(?:le)?ry|instrument)[ -]?maker|(?<!former )stock exchange",
    // Clubs, societies, orders
    "(?:football|soccer|futsal|sports?|rugby|cricket|basketball|handball|hockey|volleyball|baseball|athletics?|cycling|rowing|chess) club|franchise|team|organi[sz]ation|association|foundation|federation|(?:learned|scientific|literary|secret|catholic|religious|charitable|benevolent|national) society|consortium|charity|non-?profit|(?:philanthropic|charitable) fund|(?:trade|labou?r|students'?) union|(?:financial|banking|government|government-owned|higher-education|higher education|research) institution|(?:art)?(?:arch)?(?:diocese|eparchy)|prelature|(?:religious|clerical) congregation|(?<!classical |doric |ionic )order|denomination|orchestra|choir|(?:rock|pop|metal|music|military) band|(?:musical|dance|theat(?:er|re)) (?:group|ensemble|troupe)",
    // People
    "monarch|ruler|nizam|nawab|king|queen|emperor|empress|prince|princess|sultan|maharaja|president|politician|statesman|revolutionary|saint|daughter|nun|monk|priest|bishop|archbishop|cardinal|pope|philosopher|theologian|poet|writer|author|novelist|journalist|painter|sculptor|architect|composer|musician|singer|rapper|actor|actress|filmmaker|scientist|physicist|chemist|physician|mathematician|engineer|businessman|businesswoman|entrepreneur|footballer|cricketer|athlete|general|admiral|soldier|criminal|serial killer|murderer",
  ].join("|")})s?$`,
);
/** "France under Napoleon Bonaparte from 1804 to 1815", "Germany under Nazi rule": a country in a time that is over */
const COUNTRY_THEN =
  /^(?:city-state in ancient\b|(?:france|germany|italy|spain|portugal|britain|england|scotland|ireland|austria|hungary|poland|russia|ukraine|romania|bulgaria|serbia|yugoslavia|greece|turkey|netherlands|belgium|sweden|norway|denmark|finland|china|japan|korea|india|iran|persia|iraq|syria|egypt|ethiopia|vietnam|cambodia|laos|thailand|burma|myanmar|indonesia|philippines|mexico|brazil|cuba|haiti) (?:under|during|from|between|after|before|as)\b)/;

/** The whole line: "Eastern Catholic church" is the church of millions, "Eastern Catholic church in Kochi" has a door */
const A_CHURCH_OF_MANY = /^(?:[\p{L}-]+ )?(?:(?:eastern|oriental) (?:catholic|orthodox) church$|(?:state|autocephalous) church of\b)/u;
/** States that are told by their name when the line is about something else: "Byzantine Empire | Continuation of Rome" */
const STATE_NAME = /^(?:kingdom|empire|duchy|sultanate|republic) of\b|\p{L} (?:empire|sultanate|caliphate|shogunate)$/u;

/** "Livraria Bertrand | Portuguese book retailer": the name says that it is a shop with a door */
const A_BOOKSHOP = /^(?:livraria|librairie|libreria)\b/;

/**
 * Not a place but somebody: "Nazi Party's original paramilitary wing", "French luxury goods manufacturer". Only the line
 * about it can say so, and in the end of what it says it is: the palace of a king is a palace. A theatre by its name
 * stays a theatre when the line calls it an arts organisation.
 */
export function isSomebody(title: string, about = ""): boolean {
  const parts = allOf(about);
  if (COUNTRY_THEN.test(lineOf(about)) || A_CHURCH_OF_MANY.test(lineOf(about))) return true;
  if (canGoTo(parts) || GO_TO.test(itself(plain(title))) || A_BOOKSHOP.test(plain(title))) return false;
  return parts.some((part) => WHO.test(part)) || STATE_NAME.test(plain(title));
}

/**
 * The places a visitor would pick, best known first: nearby articles that have
 * coordinates, minus the destination itself and everyday places.
 * "Best known" is how often the article was read in the last few days; when
 * Wikipedia sends no counts, the nearest come first.
 */
export function rankSights(pages: WikiPage[], destination: string): WikiPage[] {
  const views = (p: WikiPage) => Object.values(p.pageviews ?? {}).reduce<number>((n, v) => n + (v ?? 0), 0);
  const dest = destination.trim().toLowerCase();
  return pages
    .filter((p) => {
      if (!p.title || !placeAt(p)) return false;
      if (p.title.toLowerCase() === dest || /^(?:list|timeline|history|geography|economy|demographics|culture|transport|climate|tourism) (?:of|in)\b/i.test(p.title) || isEvent(p.title, p.description) || isSomebody(p.title, p.description)) return false;
      if (OLD_CITY.test(p.description ?? "") && !AREA_NAME.test(p.title)) return true;
      if (AREA_NAME.test(p.title) || AN_AREA.test((p.description ?? "").trim())) return false;
      // A bare name says nothing to pick it by ("Jhangirpur"), unless the name itself does ("Red Fort")
      if (!p.description?.trim() && stopKind({ name: p.title }) === "own-stop") return false;
      return !isEveryday(p.title, p.description);
    })
    .sort((a, b) => views(b) - views(a) || (a.index ?? 99) - (b.index ?? 99))
    .slice(0, MAX_SIGHTS);
}

/**
 * Places to see around a destination, each with a line about it.
 *
 * Two lists are merged. "Nearest" is the 50 articles closest to the centre, which is enough for a
 * small town. In a big city those 50 are whatever stands next to the centre point, so "known" adds
 * the most linked-to articles within 20 km (the fort across town, the lake, the museum).
 * rankSights then keeps real sights and puts the most read first.
 */
export async function fetchSights(center: LatLng, destination: string, signal?: AbortSignal): Promise<Sight[]> {
  const props = {
    action: "query",
    prop: "coordinates|description|pageviews",
    colimit: "50",
    coprimary: "primary",
    pvipdays: "7",
  };
  const nearest = { ...props, generator: "geosearch", ggscoord: `${center.lat}|${center.lng}`, ggsradius: String(SIGHT_RADIUS_M), ggslimit: "50", ggsnamespace: "0" };
  const known = { ...props, generator: "search", gsrsearch: `nearcoord:${KNOWN_RADIUS_KM}km,${center.lat},${center.lng}`, gsrsort: "incoming_links_desc", gsrlimit: "50", gsrnamespace: "0" };
  const byId = new Map<number, WikiPage>();
  // One answer can arrive in parts (places first, read counts later, then the next 50): follow "continue" a few times and merge by page
  async function collect(base: Record<string, string>, rounds: number) {
    let more: Record<string, string> = {};
    for (let round = 0; round < rounds; round++) {
      const res = (await getJson(params({ ...base, ...more }), signal)) as { continue?: Record<string, string>; query?: { pages?: WikiPage[] } };
      for (const pg of res.query?.pages ?? []) {
        if (typeof pg.pageid !== "number") continue;
        const cur = byId.get(pg.pageid);
        byId.set(pg.pageid, cur ? { ...cur, ...pg, pageviews: { ...cur.pageviews, ...pg.pageviews } } : pg);
      }
      if (!res.continue) break;
      more = res.continue;
    }
  }
  await Promise.all([
    collect(nearest, 4),
    // The wider list only adds to the nearest one: if it fails, the picker still shows what is close by
    collect(known, 6).catch((e) => {
      if (signal?.aborted) throw e;
    }),
  ]);
  return rankSights([...byId.values()], destination).map((p) => ({ title: p.title!, about: plainText(p.description, 90), at: placeAt(p)! }));
}

// ---------- cache (on this phone) ----------

const STORE = "orbit.places.v1";
/** Up to December 2026 the same answers were kept with a photo of each place and who took it */
const WITH_PHOTOS = "orbit.placePhotos.v2";
const HIT_MS = 30 * 86_400_000;
const MISS_MS = 7 * 86_400_000;
const MAX_ENTRIES = 300;

interface Entry {
  p: WikiPlace | null;
  at: number;
}

let mem: Record<string, Entry> | null = null;

function load(): Record<string, Entry> {
  if (mem) return mem;
  try {
    mem = JSON.parse(localStorage.getItem(STORE) || "{}") as Record<string, Entry>;
  } catch {
    mem = {};
  }
  dropPhotos(mem);
  return mem;
}

/** Where the places are is worth keeping from the old answers; the photos go. A place that had none may be known without one, so it is looked up again. */
function dropPhotos(into: Record<string, Entry>) {
  try {
    const old = localStorage.getItem(WITH_PHOTOS);
    if (old === null) return;
    localStorage.removeItem(WITH_PHOTOS);
    for (const [key, e] of Object.entries(JSON.parse(old) as Record<string, { p?: { title?: string; at?: LatLng } | null; at?: number }>)) {
      if (e?.p?.title && e.p.at && typeof e.at === "number") into[key] ??= { p: { title: e.p.title, at: { lat: e.p.at.lat, lng: e.p.at.lng } }, at: e.at };
    }
    localStorage.setItem(STORE, JSON.stringify(into));
  } catch {
    // Storage is off, or what was in it can't be read: nothing to keep
  }
}

function save() {
  if (!mem) return;
  const keys = Object.keys(mem);
  if (keys.length > MAX_ENTRIES) for (const k of keys.sort((a, b) => mem![a].at - mem![b].at).slice(0, keys.length - MAX_ENTRIES)) delete mem[k];
  try {
    localStorage.setItem(STORE, JSON.stringify(mem));
  } catch {
    // Storage is full or off: lookups still work for this session.
  }
}

/** Same place name and (roughly) the same spot → the same cache entry. */
export function placeKey(name: string, near?: LatLng | null, withinKm = NEAR_KM): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, " ")}@${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ""}${near && withinKm !== NEAR_KM ? `~${withinKm}` : ""}`;
}

/** undefined: not looked up yet (or the answer is too old); null: looked up, nothing fits. */
export function cachedPlace(key: string, now = Date.now()): WikiPlace | null | undefined {
  const e = load()[key];
  if (!e) return undefined;
  return now - e.at > (e.p ? HIT_MS : MISS_MS) ? undefined : e.p;
}

export function rememberPlace(key: string, p: WikiPlace | null, now = Date.now()) {
  load()[key] = { p, at: now };
  save();
}

export function forgetPlaces() {
  mem = {};
  try {
    localStorage.removeItem(STORE);
  } catch {
    // nothing to clear
  }
}

// ---------- one lookup at a time per place, two at a time overall ----------

const inFlight = new Map<string, Promise<WikiPlace | null>>();
let running = 0;
const waiting: (() => void)[] = [];

async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** A place from the cache, or from Wikipedia. A failed lookup (offline, busy) is not remembered. */
export function findPlace(name: string, near?: LatLng | null, withinKm = NEAR_KM): Promise<WikiPlace | null> {
  const key = placeKey(name, near, withinKm);
  const hit = cachedPlace(key);
  if (hit !== undefined) return Promise.resolve(hit);
  let p = inFlight.get(key);
  if (!p) {
    p = slot(() => fetchPlace(name, near, withinKm))
      .then((place) => {
        rememberPlace(key, place);
        return place;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p;
}

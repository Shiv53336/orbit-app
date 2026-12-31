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

/** Articles about where people live, study, work or change trains: real places, but not what a visitor ticks. */
const NOT_A_SIGHT =
  /\b(?:district|division|subdivision|tehsil|taluka?|constituency|municipal|corporation|ward|suburb|neighbou?rhood|locality|human settlement|census town|village|town in|city in|capital of|railway|metro|station|airport|bus stand|school|college|university|institute|hospital|company|bank|newspaper|election|stadium|power station|expressway|highway)\b/i;

/**
 * "Country in South Asia", "Mandal in Andhra Pradesh": an area on the map, not a place in it. Read from the start of the
 * line, because a temple "in Tirupati district" is still a temple.
 */
const AN_AREA = /^(?:[\p{L}-]+ ){0,3}?(?:country|sovereign state|state|nation|province|region|mandal|mandalam|territory|continent|subcontinent|county|prefecture|governorate|municipality|commune|parish|canton|oblast|voivodeship|borough|arrondissement|administrative division|panchayat|metropolis|megacity|settlement)(?: (?:in|of|on|and|comprising|located)\b|$)/iu;
const AREA_NAME = /\b(?:mandal|mandalam|taluka?|tehsil|urban area|metropolitan area)$/i;

/** Things that happen, or happened, as the thing a name or a line is about: "1974 aviation accident", "Battle of Plassey" */
const HAPPENS =
  /(?:^|\s)(?:accident|incident|disaster|catastrophe|tragedy|crash|crashes|collision|derailment|hijacking|shootdown|sinking|capsizing|collapse|stampede|crush|explosion|blast|eruption|earthquake|tsunami|flood|flooding|cyclone|typhoon|hurricane|tornado|storm|landslide|mudslide|avalanche|drought|famine|epidemic|pandemic|outbreak|(?:\d{4}|nightclub|building|hotel|factory|theat(?:er|re)|cinema|train|hospital|school|forest|wild|bush|house|mall) ?fire|wildfire|bombing|shooting|stabbing|massacre|genocide|pogrom|lynching|murder|homicide|killing|manslaughter|suicide|assassination|execution|kidnapping|abduction|disappearance|robbery|heist|theft|arson|rape|assault|attack|(?:murder|criminal|crime|court|legal|rape|kidnapping) case|crime|scandal|trials|riot|unrest|protest|demonstration|uprising|rebellion|revolt|mutiny|insurrection|coup|coup d'etat|revolution|war|battle|siege|raid|skirmish|conflict|invasion|event|festival|carnival|marathon|tournament|championship|competition|summit|conference|grand prix|(?:olympic|asian|commonwealth|national|beach) games|deaths?)s?$/;
/** The same, but only in the line about it: as a part of a name these are places too ("Mill Race") */
const HAPPENS_IN_LINE = /(?:^|\s)(?:race|fair|parade|march|strike|concert|campaign|operation)s?$/;
/** "Fall of Saigon" */
const HAPPENED_TO = /^(?:the )?(?:fall|capture|liberation|sack|burning|annexation) of\b/;
/** A flight or a ship that is known for how it ended */
const LOST = /\b(?:crashed|derailed|capsized|sank|hijacked|shot down)\b/;
/** What is put up, or kept, where something happened: people do go and see it */
const REMEMBERS = /\b(?:memorial|monument|museum|battlefield|cenotaph|cemetery|graves?|ossuary|bunker|historic(?:al)? (?:site|park|place)|military park|visitor cent(?:er|re)|wreck|shipwreck|dive site)\b/;
/** Where the first few words of a name or a line end, and with them what it is: "Terrorist attack | in India", "Memorial | for the victims of the bombing" */
const AFTER_IT = /[,;:(–—]|\s(?:in|of|on|at|near|by|for|from|to|over|off|under|during|between|against|after|before|following|with|and|or|as|that|which|who|where|when|is|was|involving|causing|caused|committed|carried|held|killing|commemorating|marking|dedicated|honou?ring|located|aboard)\b/;
const itself = (text: string) => text.split(AFTER_IT)[0].trim();

/**
 * Something that happened there, not a place to go to. Its article has a pin on the map like any other: a plane crash
 * of 1974 was the first sight of Bali. The line about it says so best ("1974 aviation accident"), then its name. The
 * memorial, the museum and the battlefield stay.
 */
export function isEvent(title: string, about = ""): boolean {
  const line = plain(about).replace(/^(?:an? |the )?(?:series|string|wave|set|pair|part|one) of (?:the |an? )?/, "");
  const name = plain(title);
  const what = itself(line);
  if (HAPPENS.test(what) || HAPPENS_IN_LINE.test(what)) return true;
  if (REMEMBERS.test(what) || REMEMBERS.test(name)) return false;
  return (LOST.test(line) && !REMEMBERS.test(line)) || HAPPENS.test(itself(name)) || HAPPENED_TO.test(name) || /^\d{4}\b|\bflight \d+/.test(name);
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
      if (p.title.toLowerCase() === dest || /^(?:list|timeline|history|geography|economy|demographics|culture|transport) of\b/i.test(p.title) || isEvent(p.title, p.description)) return false;
      if (AREA_NAME.test(p.title) || AN_AREA.test((p.description ?? "").trim())) return false;
      // A bare name says nothing to pick it by ("Jhangirpur"), unless the name itself does ("Red Fort")
      if (!p.description?.trim() && stopKind({ name: p.title }) === "own-stop") return false;
      return !NOT_A_SIGHT.test(`${p.title} ${p.description ?? ""}`);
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

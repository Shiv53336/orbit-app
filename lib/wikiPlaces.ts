import { haversineKm } from "./geo";
import type { LatLng } from "./types";

/**
 * Photos of places from Wikipedia (free, no key). Used for a new trip's cover
 * and for the photo pins on the route map. Only freely licensed lead images are
 * returned, each with the credit its licence asks for.
 *
 * A photo is only used when the article is about a place: it must carry map
 * coordinates, and for a stop they must be near the stop's own pin. That keeps
 * "Lunch" or "Check in" from picking up an unrelated picture.
 */

const API = "https://en.wikipedia.org/w/api.php";

export interface PlacePhoto {
  /** Wikipedia article the photo leads, e.g. "Kashi Vishwanath Temple" */
  title: string;
  /** Small image (about 320 px wide) for pins and lists */
  thumb: string;
  /** Who made it, in plain text ("Jane Doe"); "" when the file names no author */
  author: string;
  /** Short licence name ("CC BY-SA 4.0", "Public domain"); "" when unknown */
  license: string;
  /** The file's page on Wikimedia Commons: author, licence and the full image */
  source: string;
  /** Where the article says the place is */
  at?: LatLng;
}

/** A place worth seeing near a destination, for the "pick your places" list */
export interface Sight {
  title: string;
  /** One line about it ("Hindu temple in Varanasi, India"); "" when Wikipedia has none */
  about: string;
  at: LatLng;
  photo: PlacePhoto;
}

/** How far an article's coordinates may be from the stop's pin */
export const NEAR_KM = 30;
/** For a stop with no pin of its own, checked against where the day is: anywhere a day's outing reaches */
export const AROUND_KM = 150;

interface WikiPage {
  pageid?: number;
  title?: string;
  index?: number;
  thumbnail?: { source?: string };
  pageimage?: string;
  coordinates?: { lat?: number; lon?: number }[];
  description?: string;
  /** Daily views for the last few days; a day can be null */
  pageviews?: Record<string, number | null>;
}

interface FileInfo {
  title?: string;
  imageinfo?: { descriptionurl?: string; extmetadata?: { Artist?: { value?: unknown }; LicenseShortName?: { value?: unknown } } }[];
}

const commonsPage = (file: string) => `https://commons.wikimedia.org/wiki/${encodeURIComponent(file.replace(/ /g, "_"))}`;
const fileKey = (title: string) => title.replace(/_/g, " ").toLowerCase();

/** Author, licence and source page for each file, in one request. A file the reply leaves out gets its Commons page as the source. */
async function fileCredits(files: string[], signal?: AbortSignal): Promise<Map<string, Pick<PlacePhoto, "author" | "license" | "source">>> {
  const out = new Map<string, Pick<PlacePhoto, "author" | "license" | "source">>();
  for (const f of files) out.set(fileKey(f), { author: "", license: "", source: commonsPage(f) });
  if (!files.length) return out;
  try {
    const info = (await getJson(params({ action: "query", titles: files.join("|"), prop: "imageinfo", iiprop: "extmetadata|url", iiextmetadatafilter: "Artist|LicenseShortName" }), signal)) as { query?: { pages?: FileInfo[] } };
    for (const pg of info.query?.pages ?? []) {
      const ii = pg.imageinfo?.[0];
      if (!pg.title || !ii) continue;
      const cur = out.get(fileKey(pg.title));
      if (!cur) continue;
      cur.author = plainText(ii.extmetadata?.Artist?.value);
      cur.license = plainText(ii.extmetadata?.LicenseShortName?.value, 30);
      if (ii.descriptionurl?.startsWith("https://")) cur.source = ii.descriptionurl;
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    // The photos are still shown; each source link leads to the author and licence.
  }
  return out;
}

const params = (o: Record<string, string>) => new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...o }).toString();

/** Words that describe what the group does at a stop, not where it is. */
const NOISE = /\b(?:darshan|check-?in|check-?out|visit|tour|sightseeing|morning|evening|sunrise|sunset|private|special|ride|stay|night|halt|walk|leave|reach|arrive|depart|drive|lunch|dinner|breakfast|tea|stop|trip|yatra|vacation|holiday|holidays|weekend|getaway|with|friends|family|gang|squad|and|the|to|in|at|of|our|my|days?|nights?)\b/gi;

/**
 * What to search for, most specific first: the name as written, then its parts
 * without activity words ("Kashi Vishwanath Darshan (Gate 4)" → "Kashi Vishwanath",
 * "Night stay · Mahanandi" → "Mahanandi", "Goa with friends 2027" → "Goa").
 */
export function photoQueries(name: string): string[] {
  const base = name.replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
  const parts = base
    .split(/\s[—–→-]\s|,|•|\||·|→/)
    .map((part) => part.replace(/\d+/g, " ").replace(NOISE, " ").replace(/[^\p{L}\p{M}\s'.-]/gu, " ").replace(/\s+/g, " ").trim())
    .filter((part) => part.length >= 3);
  return [...new Set([base, ...parts.slice(0, 2)].filter((q) => q.length >= 3))];
}

/**
 * The first search result that is a place with a free photo. With `near`, the
 * article must sit within NEAR_KM of it.
 */
export function pickPage(pages: WikiPage[], near?: LatLng | null, withinKm = NEAR_KM): WikiPage | null {
  const sorted = [...pages].sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const p of sorted) {
    const c = p.coordinates?.[0];
    if (!p.title || !p.thumbnail?.source || !showsThePlace(p.pageimage) || typeof c?.lat !== "number" || typeof c?.lon !== "number") continue;
    if (near && haversineKm(near, { lat: c.lat, lng: c.lon }) > withinKm) continue;
    return p;
  }
  return null;
}

/** Plain text from a Commons metadata value, which is HTML ("<a href=…>Jane</a>"). */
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

/** "Photo: Jane Doe · CC BY-SA 4.0 · Wikimedia Commons" */
export function creditLine(p: Pick<PlacePhoto, "author" | "license">): string {
  return ["Photo: " + (p.author || "Wikimedia Commons"), p.license, p.author ? "Wikimedia Commons" : ""].filter(Boolean).join(" · ");
}

async function getJson(query: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(`${API}?${query}`, { signal });
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  return res.json();
}

/** Looks a place up on Wikipedia. Null when nothing fits; throws when the lookup itself fails. */
export async function fetchPlacePhoto(name: string, near?: LatLng | null, signal?: AbortSignal, width = 320, withinKm = NEAR_KM): Promise<PlacePhoto | null> {
  for (const q of photoQueries(name)) {
    const found = (await getJson(
      params({ action: "query", generator: "search", gsrsearch: q, gsrlimit: "5", gsrnamespace: "0", prop: "pageimages|coordinates", piprop: "thumbnail|name", pithumbsize: String(width), pilicense: "free", pilimit: "5", colimit: "5", coprimary: "primary" }),
      signal,
    )) as { query?: { pages?: WikiPage[] } };
    const page = pickPage(found.query?.pages ?? [], near, withinKm);
    if (!page) continue;
    const file = `File:${page.pageimage}`;
    const credit = (await fileCredits([file], signal)).get(fileKey(file))!;
    const c = page.coordinates![0];
    return { title: page.title!, thumb: page.thumbnail!.source!, ...credit, at: { lat: c.lat!, lng: c.lon! } };
  }
  return null;
}

// ---------- places to see near a destination ----------

/** Wikipedia's nearby search reaches 10 km at most */
const SIGHT_RADIUS_M = 10_000;
/** The well-known places of a big city spread wider than that: the search for those reaches this far */
const KNOWN_RADIUS_KM = 20;
export const MAX_SIGHTS = 24;

/** Lead pictures that do not show the place: maps, logos, flags, seals and collages of small photos. */
const NOT_A_PHOTO = /(?:montage|collage|locat(?:or|ion)[ _-]?map|[ _-]map[ _.-]|^map[ _-]|logo|flag[ _-]of|seal[ _-]of|emblem|coat[ _-]of[ _-]arms|\.svg$)/i;
export const showsThePlace = (file: string | undefined): boolean => !!file && !NOT_A_PHOTO.test(file);

/** Articles about where people live, study, work or change trains: real places, but not what a visitor ticks. */
const NOT_A_SIGHT =
  /\b(?:district|division|subdivision|tehsil|taluka?|constituency|municipal|corporation|ward|suburb|neighbou?rhood|locality|human settlement|census town|village|town in|city in|capital of|railway|metro|station|airport|bus stand|school|college|university|institute|hospital|company|bank|newspaper|election|stadium|power station|expressway|highway)\b/i;

/**
 * The places a visitor would pick, best known first: nearby articles that have a
 * free photo and coordinates, minus the destination itself and everyday places.
 * "Best known" is how often the article was read in the last few days; when
 * Wikipedia sends no counts, the nearest come first.
 */
export function rankSights(pages: WikiPage[], destination: string): WikiPage[] {
  const views = (p: WikiPage) => Object.values(p.pageviews ?? {}).reduce<number>((n, v) => n + (v ?? 0), 0);
  const dest = destination.trim().toLowerCase();
  return pages
    .filter((p) => {
      const c = p.coordinates?.[0];
      if (!p.title || !p.thumbnail?.source || !showsThePlace(p.pageimage) || typeof c?.lat !== "number" || typeof c?.lon !== "number") return false;
      if (p.title.toLowerCase() === dest || /^(?:list|timeline|history|geography|economy|demographics|culture|transport) of\b/i.test(p.title)) return false;
      return !NOT_A_SIGHT.test(`${p.title} ${p.description ?? ""}`);
    })
    .sort((a, b) => views(b) - views(a) || (a.index ?? 99) - (b.index ?? 99))
    .slice(0, MAX_SIGHTS);
}

/**
 * Places to see around a destination, each with a photo and its credit.
 *
 * Two lists are merged. "Nearest" is the 50 articles closest to the centre, which is enough for a
 * small town. In a big city those 50 are whatever stands next to the centre point, so "known" adds
 * the most linked-to articles within 20 km (the fort across town, the lake, the museum).
 * rankSights then keeps real sights and puts the most read first.
 */
export async function fetchSights(center: LatLng, destination: string, signal?: AbortSignal): Promise<Sight[]> {
  const props = {
    action: "query",
    prop: "pageimages|coordinates|description|pageviews",
    piprop: "thumbnail|name",
    pithumbsize: "320",
    pilicense: "free",
    pilimit: "50",
    colimit: "50",
    coprimary: "primary",
    pvipdays: "7",
  };
  const nearest = { ...props, generator: "geosearch", ggscoord: `${center.lat}|${center.lng}`, ggsradius: String(SIGHT_RADIUS_M), ggslimit: "50", ggsnamespace: "0" };
  const known = { ...props, generator: "search", gsrsearch: `nearcoord:${KNOWN_RADIUS_KM}km,${center.lat},${center.lng}`, gsrsort: "incoming_links_desc", gsrlimit: "50", gsrnamespace: "0" };
  const byId = new Map<number, WikiPage>();
  // One answer can arrive in parts (photos first, read counts later, then the next 50): follow "continue" a few times and merge by page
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
  const best = rankSights([...byId.values()], destination);
  const credits = await fileCredits(best.map((p) => `File:${p.pageimage}`), signal);
  return best.map((p) => {
    const at = { lat: p.coordinates![0].lat!, lng: p.coordinates![0].lon! };
    return { title: p.title!, about: plainText(p.description, 90), at, photo: { title: p.title!, thumb: p.thumbnail!.source!, ...credits.get(fileKey(`File:${p.pageimage}`))!, at } };
  });
}

// ---------- cache (on this phone) ----------

const STORE = "orbit.placePhotos.v2";
const HIT_MS = 30 * 86_400_000;
const MISS_MS = 7 * 86_400_000;
const MAX_ENTRIES = 300;

interface Entry {
  p: PlacePhoto | null;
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
  return mem!;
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
export function photoKey(name: string, near?: LatLng | null, withinKm = NEAR_KM): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, " ")}@${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ""}${near && withinKm !== NEAR_KM ? `~${withinKm}` : ""}`;
}

/** undefined: not looked up yet (or the answer is too old); null: looked up, nothing fits. */
export function cachedPhoto(key: string, now = Date.now()): PlacePhoto | null | undefined {
  const e = load()[key];
  if (!e) return undefined;
  return now - e.at > (e.p ? HIT_MS : MISS_MS) ? undefined : e.p;
}

export function rememberPhoto(key: string, p: PlacePhoto | null, now = Date.now()) {
  load()[key] = { p, at: now };
  save();
}

export function forgetPlacePhotos() {
  mem = {};
  try {
    localStorage.removeItem(STORE);
  } catch {
    // nothing to clear
  }
}

// ---------- one lookup at a time per place, two at a time overall ----------

const inFlight = new Map<string, Promise<PlacePhoto | null>>();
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

/** A place's photo from the cache, or from Wikipedia. A failed lookup (offline, busy) is not remembered. */
export function placePhoto(name: string, near?: LatLng | null, withinKm = NEAR_KM): Promise<PlacePhoto | null> {
  const key = photoKey(name, near, withinKm);
  const hit = cachedPhoto(key);
  if (hit !== undefined) return Promise.resolve(hit);
  let p = inFlight.get(key);
  if (!p) {
    p = slot(() => fetchPlacePhoto(name, near, undefined, undefined, withinKm))
      .then((photo) => {
        rememberPhoto(key, photo);
        return photo;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p;
}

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
}

/** How far an article's coordinates may be from the stop's pin */
export const NEAR_KM = 30;

interface WikiPage {
  title?: string;
  index?: number;
  thumbnail?: { source?: string };
  pageimage?: string;
  coordinates?: { lat?: number; lon?: number }[];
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
export function pickPage(pages: WikiPage[], near?: LatLng | null): WikiPage | null {
  const sorted = [...pages].sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const p of sorted) {
    const c = p.coordinates?.[0];
    if (!p.title || !p.thumbnail?.source || !p.pageimage || typeof c?.lat !== "number" || typeof c?.lon !== "number") continue;
    if (near && haversineKm(near, { lat: c.lat, lng: c.lon }) > NEAR_KM) continue;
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
export async function fetchPlacePhoto(name: string, near?: LatLng | null, signal?: AbortSignal, width = 320): Promise<PlacePhoto | null> {
  for (const q of photoQueries(name)) {
    const found = (await getJson(
      params({ action: "query", generator: "search", gsrsearch: q, gsrlimit: "5", gsrnamespace: "0", prop: "pageimages|coordinates", piprop: "thumbnail|name", pithumbsize: String(width), pilicense: "free", pilimit: "5", colimit: "5", coprimary: "primary" }),
      signal,
    )) as { query?: { pages?: WikiPage[] } };
    const page = pickPage(found.query?.pages ?? [], near);
    if (!page) continue;
    const file = `File:${page.pageimage}`;
    let author = "";
    let license = "";
    let source = `https://commons.wikimedia.org/wiki/${encodeURIComponent(file.replace(/ /g, "_"))}`;
    try {
      const info = (await getJson(params({ action: "query", titles: file, prop: "imageinfo", iiprop: "extmetadata|url", iiextmetadatafilter: "Artist|LicenseShortName" }), signal)) as {
        query?: { pages?: { imageinfo?: { descriptionurl?: string; extmetadata?: { Artist?: { value?: unknown }; LicenseShortName?: { value?: unknown } } }[] }[] };
      };
      const ii = info.query?.pages?.[0]?.imageinfo?.[0];
      author = plainText(ii?.extmetadata?.Artist?.value);
      license = plainText(ii?.extmetadata?.LicenseShortName?.value, 30);
      if (ii?.descriptionurl?.startsWith("https://")) source = ii.descriptionurl;
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      // The photo is still shown; its source link leads to the author and licence.
    }
    return { title: page.title!, thumb: page.thumbnail!.source!, author, license, source };
  }
  return null;
}

// ---------- cache (on this phone) ----------

const STORE = "orbit.placePhotos.v1";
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
export function photoKey(name: string, near?: LatLng | null): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, " ")}@${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ""}`;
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
export function placePhoto(name: string, near?: LatLng | null): Promise<PlacePhoto | null> {
  const key = photoKey(name, near);
  const hit = cachedPhoto(key);
  if (hit !== undefined) return Promise.resolve(hit);
  let p = inFlight.get(key);
  if (!p) {
    p = slot(() => fetchPlacePhoto(name, near))
      .then((photo) => {
        rememberPhoto(key, photo);
        return photo;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p;
}

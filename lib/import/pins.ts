import { onTheWay, photoPlace, shortPlace } from "../../components/trip/placeName";
import { haversineKm, searchPlaces, type PlaceHit } from "../geo";
import { inArea, nameFit, nearAny, wordsOf } from "../placeMatch";
import type { Day, LatLng } from "../types";

/**
 * Finds the map pins of a plan's stops in the open map (lib/placeServer.ts: free, online only).
 *
 * A pin in the wrong place is worse than none: it bends the route, the km and Navigate. So a hit counts only when its
 * name says what the plan says (lib/placeMatch.ts) and it stands where the plan is:
 *
 * 1. The import gives most stops a search with the town and the state ("Sakshi Ganapati Temple, Srisailam, Andhra
 *    Pradesh, India"). The whole of it is asked first. A hit in that town is the one, however far the last stop was: a
 *    flight, a night train, the next country.
 * 2. Else the town is looked up, once, and the place by its name alone in the area round it.
 * 3. Else the town is all that is known: the pin stands there and says so (`town`), for somebody to put right.
 *
 * A stop with nothing but its name (a plan read on the phone, one typed by hand) is looked for round the towns of its
 * day. "Lunch" and "Dinner, rest" name no place and are never asked for. Stops are looked for one after another, in the
 * plan's order.
 */

const MAX_HOP_KM = 600;
/** A sight belongs to its town within this distance */
const TOWN_KM = 40;
const FITS = 0.6;
/** With no town to hold it against, the name has to fit well */
const FITS_ALONE = 0.8;

export interface PinQuery {
  key: string;
  /** The map search the import made: the place, its town, its state */
  query: string;
  /** What the plan calls it */
  place: string;
  /** The towns of its day, in order, for a stop whose search names none */
  around?: string[];
}

export interface FoundPin {
  coords: LatLng;
  /** Only this town was found: the pin stands on it, not on the place */
  town?: string;
}

/** Of `hits`, the one on the route: within reach of any pin found so far, nearest the last one. */
export function onRoute<T extends { coords: LatLng }>(hits: T[], near: LatLng, found: LatLng[]): T | undefined {
  return hits.filter((h) => nearAny(h.coords, [near, ...found], MAX_HOP_KM)).sort((x, y) => haversineKm(near, x.coords) - haversineKm(near, y.coords))[0];
}

/** A simpler name for a second try: "Kashi Vishwanath Darshan (Gate 4)" → "Kashi Vishwanath". */
export function simplerName(place: string): string {
  return place
    .replace(/\(.*?\)/g, " ")
    .split(/\s[—–-]\s|[,;•|:]/)[0]
    .split(/\s+(?:and|&|\/|with|via)\s+/i)[0]
    .replace(/\b(?:darshan|check-?in|check-?out|visit|tour|sightseeing|early|late|morning|evening|night|sunrise|sunset|private|special|ride|stay|walk|entry|slot|aarti)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const isTown = (h: PlaceHit) => /^(?:place:(?!state|country|region|province|continent|ocean|sea)|boundary:)/.test(h.kind ?? "");
const isWide = (h: PlaceHit) => /^place:(?:state|country|region|province|continent)/.test(h.kind ?? "");
const ascii = (s: string) => /[a-z]/i.test(s);

/** The towns a day goes through, from its title and where it sleeps: "Hyderabad → Srisailam → Mahanandi" */
export function townsOf(day: Pick<Day, "title" | "titleEn" | "stay" | "stayEn"> | undefined, more: string[] = []): string[] {
  const title = day?.titleEn || day?.title || "";
  const parts = /^Day \d+/.test(title) ? [] : title.split(/→|->|›|—|–|\s-\s|[,;:|/()]|\s(?:and|&|to|via)\s/i);
  const names = [...parts, ...(day?.stayEn || day?.stay || "").split(/[,/()]|\s(?:or|and)\s/i), ...more].map((s) => simplerName(shortPlace(s.trim() || "-"))).filter((s) => s.length >= 3 && wordsOf(s).length <= 3 && !/\d/.test(s) && photoPlace(s));
  return names.filter((n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i).slice(0, 5);
}

/**
 * `onPin` gets null when nothing was found. `unsure` is then true when a search could not be made (no signal, the map
 * service busy): "not found" is not known, and the stop is worth another try later. After two of those in a row the
 * rest is not asked for at all: the service wants a pause.
 */
export async function matchPins(queries: PinQuery[], start: LatLng | null, onPin: (key: string, coords: LatLng | null, unsure?: boolean, town?: string) => void, signal?: AbortSignal): Promise<void> {
  let near = start;
  /** Every pin found, so a stop can also match near an earlier part of the route (the way home) */
  const found: LatLng[] = start ? [start] : [];
  /** Where the stop before this one is, when that is known */
  let before = start;
  const anchors = new Map<string, PlaceHit | null>();
  let failed = 0;

  const ask = (text: string, opts: { near?: LatLng | null; within?: LatLng; km?: number } = {}) =>
    searchPlaces(text, opts.near ?? null, signal, { own: true, ...(opts.within ? { within: { at: opts.within, km: opts.km ?? TOWN_KM } } : {}) });

  /** Does the hit's address agree with the town, state and country the search names? Under 0: it names another state. */
  const agrees = (h: PlaceHit, context: string[]): number => {
    if (!context.length) return 0;
    const area = `${h.area ?? h.detail}, ${isTown(h) ? h.label : ""}`;
    const hit = context.map((c) => inArea(area, c));
    const score = hit.reduce((t, yes, i) => t + (yes ? (context.length - i) / context.length : 0), 0);
    // "…, Telangana, India" and a hit in Kerala
    return context.length > 1 && !hit.slice(0, -1).some(Boolean) ? -1 : score;
  };

  const best = (hits: PlaceHit[], name: string, least: number, context: string[], ok: (h: PlaceHit) => boolean) =>
    hits
      .map((h, i) => ({ h, fit: ascii(name) ? nameFit(h.label, name) : i === 0 ? FITS_ALONE : 0, agree: agrees(h, context), i }))
      .filter((x) => x.fit >= least && x.agree >= 0 && ok(x.h))
      .sort((a, b) => b.fit + b.agree * 0.3 - (a.fit + a.agree * 0.3) || (near ? haversineKm(near, a.h.coords) - haversineKm(near, b.h.coords) : a.i - b.i))[0]?.h ?? null;

  /** The town a search names, looked up once: "Srisailam, Andhra Pradesh, India" */
  const locate = async (context: string[]): Promise<PlaceHit | null> => {
    const text = context.join(", ");
    const key = text.toLowerCase();
    if (anchors.has(key)) return anchors.get(key)!;
    const hits = await ask(text, { near });
    const town = best(hits, context[0], FITS_ALONE, context.slice(1), (h) => isTown(h) && (context.length > 1 || !near || nearAny(h.coords, [near, ...found], MAX_HOP_KM))) ?? best(hits, context[0], FITS_ALONE, context.slice(1), isWide);
    anchors.set(key, town);
    return town;
  };

  const withTown = async (q: PinQuery, name: string, context: string[]): Promise<FoundPin | null> => {
    const hits = await ask(q.query, { near });
    const first = best(hits, name, FITS, context, () => true);
    // In the very town the search names, or the town itself
    if (first && context.length && inArea(`${first.area ?? ""}`, context[0])) return { coords: first.coords };
    if (first && isTown(first) && nameFit(first.label, name) >= 0.9) return { coords: first.coords };
    const town = context.length > 1 ? await locate(context) : null;
    if (town && isTown(town)) {
      if (first && haversineKm(first.coords, town.coords) <= TOWN_KM) return { coords: first.coords };
      for (const text of [name, simplerName(q.place)].filter((t, i, all) => photoPlace(t) && all.indexOf(t) === i)) {
        // The town's own name again is the town, not a sight in it
        if (nameFit(town.label, text) >= 0.9) return { coords: town.coords };
        const hit = best(await ask(text, { within: town.coords }), text, FITS, [], (h) => haversineKm(h.coords, town.coords) <= TOWN_KM);
        if (hit) return { coords: hit.coords };
      }
      return { coords: town.coords, town: town.label };
    }
    // No town to hold it against: on the route, and by its full name
    if (!first || nameFit(first.label, name) < FITS_ALONE) return null;
    return !near || agrees(first, context) > 0 || nearAny(first.coords, [near, ...found], MAX_HOP_KM) ? { coords: first.coords } : null;
  };

  const byName = async (q: PinQuery): Promise<FoundPin | null> => {
    const said = (q.query || q.place).trim();
    // "Leave for Mahanandi", "To Madurai": the group is still where the stop before was
    if (onTheWay(said)) return before && !/\bon the way\b/i.test(said) ? { coords: before } : null;
    const name = photoPlace(said);
    if (!name) return null;
    const towns: PlaceHit[] = [];
    for (const t of q.around ?? []) {
      // One of the day's own towns
      const town = await locate([t]);
      if (town && isTown(town)) towns.push(town);
      if (nameFit(t, name) >= 0.9) return town ? { coords: town.coords } : null;
    }
    const spots = towns.map((t) => t.coords);
    const near2 = spots[0] ?? near;
    const hits = await ask(name, { near: near2 });
    const close = best(hits, name, FITS_ALONE, [], (h) => (spots.length ? nearAny(h.coords, spots, TOWN_KM) : !near || nearAny(h.coords, [near, ...found], isTown(h) ? MAX_HOP_KM : 150)));
    if (close) return { coords: close.coords };
    for (const text of [name, simplerName(name)].filter((t, i, all) => photoPlace(t) && all.indexOf(t) === i))
      for (const at of spots.slice(0, 3)) {
        const hit = best(await ask(text, { within: at }), text, FITS, [], () => true);
        if (hit) return { coords: hit.coords };
      }
    // A town on the way that the day's title leaves out
    const town = best(hits, name, 0.9, [], (h) => isTown(h) && (!near || nearAny(h.coords, [near, ...found, ...spots], MAX_HOP_KM / 2)));
    return town ? { coords: town.coords } : null;
  };

  for (const q of queries) {
    if (signal?.aborted) return;
    if (failed >= 2) {
      onPin(q.key, null, true);
      continue;
    }
    const parts = q.query.split(",").map((s) => s.trim()).filter(Boolean);
    try {
      const direct = parts.length > 1 && !/^\s*-?\d/.test(q.query) && photoPlace(parts[0]) ? await withTown(q, parts[0], parts.slice(1)) : await byName(q);
      if (signal?.aborted) return;
      failed = 0;
      if (direct) {
        near = before = direct.coords;
        found.push(direct.coords);
        onPin(q.key, direct.coords, false, direct.town);
      } else {
        if (photoPlace(q.query || q.place)) before = null;
        onPin(q.key, null, false);
      }
    } catch {
      if (signal?.aborted) return;
      failed++;
      before = null;
      onPin(q.key, null, true);
    }
  }
}

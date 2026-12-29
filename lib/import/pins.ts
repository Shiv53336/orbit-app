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
    .replace(/\s+(?:area|region|town|city|village|district)$/i, " ")
    .replace(/\b(?:darshan|check-?in|check-?out|visit|tour|sightseeing|early|late|morning|evening|night|sunrise|sunset|private|special|ride|stay|walk|entry|slot|aarti)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const isTown = (h: PlaceHit) => /^(?:place:(?!state|country|region|province|continent|ocean|sea)|boundary:)/.test(h.kind ?? "");
const isWide = (h: PlaceHit) => /^place:(?:state|country|region|province|continent)/.test(h.kind ?? "");

/**
 * What kind of thing the map says it is, beside its name. A town's own dot before the outline of its district, whose
 * middle can be 25 km off; a sight before a shop; and a street, a bus stop or a school called after a place is not the
 * place, unless the plan says so.
 */
function kindFit(h: PlaceHit, wanted: string): number {
  const [key, value] = (h.kind ?? "").split(":");
  const said = (re: RegExp) => re.test(wanted);
  if (key === "place") return /^(?:city|town|island|archipelago)$/.test(value) ? 0.15 : /^(?:village|suburb|quarter|locality)$/.test(value) ? 0.08 : 0;
  if (key === "boundary") return 0;
  if (key === "highway") return said(/\b(?:road|street|highway|avenue|marg|lane|bus|crossing|square)\b/i) ? 0 : -1;
  if (/^(?:railway|public_transport)$/.test(key) || /station/.test(value)) return said(/station|junction|railway|train|metro|bus/i) ? 0.1 : -0.15;
  if (/^(?:tourism|historic|natural|leisure|man_made|waterway|water)$/.test(key) || /^(?:place_of_worship|marketplace|theatre|ferry_terminal)$/.test(value)) return /hotel|hostel|guest_house|apartment/.test(value) && !said(/hotel|resort|lodge|inn|hostel|stay|villa|residency/i) ? -0.2 : 0.1;
  if (key === "aeroway") return said(/airport|airfield|fly|flight/i) ? 0.15 : -0.3;
  if (/^(?:shop|office|healthcare|craft|power|landuse)$/.test(key) || /^(?:school|college|kindergarten|childcare|bank|atm|parking|post_office|health_post|clinic|hospital|fuel|pharmacy|police)$/.test(value)) return said(/school|college|hospital|bank|shop|store|mall|market/i) ? 0 : -0.3;
  return 0;
}
/** The stop is where the way ends: "Trek to Phakding", "Fly to Lukla", "Reach Tirumala" */
const GETS_THERE = /^(?:(?:fly|flight|trek|hike|walk|climb|train|bus|ferry|boat|cruise)\s+to|reach|arrive\s+(?:at|in))\s+(\S.*)$/i;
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
  const ways = new Map<string, Map<string, PlaceHit>>();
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
      .map((x) => ({ ...x, is: x.fit + kindFit(x.h, name) }))
      .filter((x) => x.fit >= least && x.is >= least - 0.15 && x.agree >= 0 && ok(x.h))
      .sort((a, b) => b.is + b.agree * 0.3 - (a.is + a.agree * 0.3) || (near ? haversineKm(near, a.h.coords) - haversineKm(near, b.h.coords) : a.i - b.i))[0]?.h ?? null;

  /** The town a search names, looked up once: "Srisailam, Andhra Pradesh, India". "Telangana, India" is a state. */
  const locate = async (context: string[]): Promise<PlaceHit | null> => {
    const text = context.join(", ");
    const key = text.toLowerCase();
    if (anchors.has(key)) return anchors.get(key)!;
    const hits = await ask(text, { near });
    const wide = best(hits, context[0], 0.9, context.slice(1), isWide);
    const town = wide && context.length <= 2 ? wide : (best(hits, context[0], 0.9, context.slice(1), isTown) ?? wide);
    anchors.set(key, town);
    return town;
  };

  /**
   * The towns a day's title names, all at once: there are a dozen Alampurs, and the one between Anantapur and Hyderabad
   * is the one on the shortest way through all of them.
   */
  const alongDay = async (names: string[]): Promise<Map<string, PlaceHit>> => {
    const key = names.join("|").toLowerCase();
    const known = ways.get(key);
    if (known) return known;
    const places: { name: string; hits: PlaceHit[] }[] = [];
    for (const name of names) {
      const hits = (await ask(name, { near })).filter((h) => isTown(h) && nameFit(h.label, name) >= 0.9).slice(0, 8);
      if (hits.length) places.push({ name, hits });
    }
    // A village or a district's outline has to be this much nearer than a town to be the one (km)
    const size = (h: PlaceHit) => (/^place:(?:city|town|island)/.test(h.kind ?? "") ? 0 : /^place:village/.test(h.kind ?? "") ? 80 : /^boundary/.test(h.kind ?? "") ? 40 : 150);
    let ends: { km: number; way: PlaceHit[] }[] = [{ km: 0, way: [] }];
    for (const { name, hits } of places)
      ends = hits.map((h) =>
        ends
          .map((e) => {
            const from = e.way.at(-1)?.coords ?? near;
            return { km: e.km + size(h) + (1 - nameFit(h.label, name)) * 1000 + (from ? Math.min(3000, haversineKm(from, h.coords)) : 0), way: [...e.way, h] };
          })
          .reduce((a, b) => (b.km < a.km ? b : a)),
      );
    const way = ends.reduce((a, b) => (b.km < a.km ? b : a)).way;
    const out = new Map(places.map((p, i) => [p.name, way[i]]));
    ways.set(key, out);
    return out;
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
    // No town to hold it against: by its full name, in the state it names or on the route
    const sure = (h: PlaceHit | null): FoundPin | null => (h && nameFit(h.label, name) >= FITS_ALONE && (!near || agrees(h, context) > 0 || nearAny(h.coords, [near, ...found], MAX_HOP_KM)) ? { coords: h.coords } : null);
    if (sure(first)) return sure(first);
    for (const text of [simplerName(shortPlace(name)), simplerName(q.place)].filter((t, i, all) => t !== name && photoPlace(t) && all.indexOf(t) === i)) {
      const hit = best(await ask(text, { near }), text, FITS_ALONE, context, () => true);
      if (hit && (agrees(hit, context) > 0 || (near && nearAny(hit.coords, [near, ...found], MAX_HOP_KM / 2)))) return { coords: hit.coords };
    }
    return null;
  };

  const byName = async (q: PinQuery): Promise<FoundPin | null> => {
    const said = (q.query || q.place).trim();
    // "Leave for Mahanandi", "To Madurai": the group is still where the stop before was. "Trek to Phakding" is at its end.
    const over = GETS_THERE.exec(said)?.[1];
    if (!over && onTheWay(said)) return before && !/\bon the way\b/i.test(said) ? { coords: before } : null;
    const name = photoPlace(over ?? said);
    if (!name) return null;
    const towns = await alongDay(q.around ?? []);
    // One of the day's own towns
    for (const [t, town] of towns) if (nameFit(t, simplerName(name)) >= 0.9) return { coords: town.coords };
    // From the town where the group is now, onwards. The ones behind it only when nobody knows where that is
    const all = [...towns.values()].map((t) => t.coords);
    const here = near && all.length ? all.reduce((a, b, i) => (haversineKm(near!, b) < haversineKm(near!, all[a]) ? i : a), 0) : 0;
    const spots = [...all.slice(here), ...(before ? [] : all.slice(0, here))];
    const texts = [name, simplerName(name)].filter((t, i, list) => photoPlace(t) && list.indexOf(t) === i);
    const text = texts[texts.length - 1];
    const hits = await ask(text, { near: spots[0] ?? near });
    for (const at of spots) {
      const close = best(hits, text, FITS_ALONE, [], (h) => haversineKm(h.coords, at) <= TOWN_KM);
      if (close) return { coords: close.coords };
    }
    const reach = [...(near ? [near] : []), ...found, ...spots];
    // A town on the way that the day's title leaves out
    const passed = best(hits, text, 0.95, [], (h) => isTown(h) && (!reach.length || nearAny(h.coords, reach, MAX_HOP_KM / 2)));
    if (passed) return { coords: passed.coords };
    for (const t of texts)
      for (const at of spots.slice(0, 3)) {
        const hit = best(await ask(t, { within: at }), t, FITS, [], () => true);
        if (hit) return { coords: hit.coords };
      }
    // A place with that very name, a day's drive off at most
    const far = best(hits, text, 0.95, [], (h) => !reach.length || nearAny(h.coords, reach, 200));
    return far ? { coords: far.coords } : null;
  };

  for (const q of queries) {
    if (signal?.aborted) return;
    if (failed >= 2) {
      onPin(q.key, null, true);
      continue;
    }
    // "Hosur, check-in, rest" is a name with what is done there, not a place with its town and state
    const parts = q.query.split(",").map((s) => s.trim()).filter((s) => s && photoPlace(s));
    try {
      const direct = parts.length > 1 && !/^\s*-?\d/.test(q.query) && photoPlace(q.query.split(",")[0]) ? await withTown(q, parts[0], parts.slice(1)) : await byName(q);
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

import { addPlaces, type ArrangeMode, type PickedPlace } from "./arrange";
import { addDays, parseISODate, toISODate } from "./dates";
import { evenDays, fitDays, spanLabel, toDestinations, type PlaceStay } from "./destinations";
import { haversineKm, type PlaceHit } from "./geo";
import { plain } from "./photoSearch";
import type { Day, LatLng } from "./types";
import { whichPlace } from "./whichPlace";

/** What the New trip steps work out from the places, the dates and the sights. No screens and no network here. */

/** A trip's name is at most this long everywhere (the form, Trip info, an import) */
export const MAX_TRIP_NAME = 60;

/** A place somebody can start from. Its drawing is the one the place has everywhere (lib/silhouette.ts). */
export interface TripIdea {
  name: string;
  country: string;
  coords: LatLng;
}

/** "Ideas to start with": one place in each part of the world and of each kind. Not a ranking, so nothing is said about how popular they are. */
export const TRIP_IDEAS: TripIdea[] = [
  { name: "Bali", country: "Indonesia", coords: { lat: -8.4095, lng: 115.1889 } },
  { name: "Jaipur", country: "India", coords: { lat: 26.9124, lng: 75.7873 } },
  { name: "Interlaken", country: "Switzerland", coords: { lat: 46.6863, lng: 7.8632 } },
  { name: "Tulum", country: "Mexico", coords: { lat: 20.2114, lng: -87.4654 } },
  { name: "Luxor", country: "Egypt", coords: { lat: 25.6872, lng: 32.6396 } },
  { name: "Siem Reap", country: "Cambodia", coords: { lat: 13.3633, lng: 103.8564 } },
];

/** Words inside a place's name that stay small: "Rio de Janeiro", "Isle of Man", "Stratford-upon-Avon" */
const SMALL = new Set("a am an and au aux da das de del della delle den der des di do dos du e en et i in la las le les of on sur the und upon van von y".split(" "));
/** A place typed in small letters gets its capitals: "new delhi" → "New Delhi". Anything with a capital of its own is left alone. */
export function placeCase(name: string): string {
  if (name !== name.toLowerCase()) return name;
  return name.replace(/(^|[\s-])([\p{L}\p{M}'’]+)/gu, (all, gap: string, word: string) => (gap && SMALL.has(word) ? all : gap + word[0].toUpperCase() + word.slice(1)));
}

export interface Typed {
  name: string;
  hit: PlaceHit | null;
  /** The one to ask about: "Did you mean Sintra?" */
  meant: PlaceHit | null;
  /** The whole name was typed, and more than one place has it (lib/whichPlace.ts) */
  several?: true;
}

/**
 * The place still standing in the search box when somebody goes on: the result of exactly that name, else the words
 * as they are ("Sint" never becomes a town nobody chose). When they are only the start of a result, or the name of
 * several places, the likeliest is `meant`, to ask about. Null when there is nothing to add: too short to be a place, or
 * the one that was added last. `near`: the trip's last place on the map.
 */
export function typedPlace(q: string, hits: PlaceHit[], last: { name: string } | undefined, near: LatLng | null = null): Typed | null {
  const typed = q.trim();
  const same = (name: string) => name.toLowerCase() === typed.toLowerCase();
  if (typed.length < 2 || (last && same(last.name))) return null;
  // "Malaga" is Málaga
  const which = whichPlace(typed, hits, near);
  if (which?.ask) return { name: typed, hit: null, meant: which.hit, several: true };
  if (which) return { name: which.hit?.label ?? typed, hit: which.hit, meant: null };
  const start = hits.find((h) => plain(h.label).startsWith(plain(typed)));
  return { name: typed, hit: null, meant: start ? (whichPlace(start.label, hits, near)?.hit ?? start) : null };
}

/**
 * What Enter in the search box adds: a result, `words` for what was typed as it is, or null when there is nothing. `ask`:
 * several places have this name, so one has to be tapped in the list.
 */
export function enteredPlace(q: string, hits: PlaceHit[], near: LatLng | null): PlaceHit | "words" | "ask" | null {
  const p = typedPlace(q, hits, undefined, near);
  if (p?.several) return "ask";
  // Orbit knows the place, and the list has only others of its name
  if (p && !p.hit && whichPlace(p.name, hits, near)) return "words";
  return p?.hit ?? hits[0] ?? null;
}

/** The country at the end of a search result's second line ("Kyoto Prefecture, Japan" → "Japan"). */
export const countryOf = (detail: string | undefined): string => (detail ?? "").split(",").pop()!.trim();

/**
 * The name a trip gets until somebody types one: "Kyoto trip", "Kyoto and Nara", "Japan trip" for three or more
 * places in one country, else "Kyoto and 2 more". Never longer than a trip's name may be.
 */
export function autoTripName(route: { name: string; detail?: string }[]): string {
  // A round trip ends where it began: that place is named once
  const places = route.filter((p, i) => route.findIndex((x) => x.name === p.name) === i);
  if (!places.length) return "";
  const [first, second] = places;
  const countries = new Set(places.map((p) => countryOf(p.detail)));
  const [country] = countries;
  const name =
    places.length === 1
      ? `${first.name} trip`
      : places.length === 2
        ? `${first.name} and ${second.name}`
        : countries.size === 1 && country
          ? `${country} trip`
          : `${first.name} and ${places.length - 1} more`;
  return name.length <= MAX_TRIP_NAME ? name : first.name.slice(0, MAX_TRIP_NAME).trim();
}

/**
 * One day more (`by` 1) or less (-1) in place `i`. The trip keeps its length: the day comes from the longest other
 * place, or goes to the next one. The same list comes back when there is no day to give.
 */
export function moveDay(days: number[], i: number, by: 1 | -1): number[] {
  let other = -1;
  if (by === 1) days.forEach((d, j) => (other = j !== i && d > 1 && (other < 0 || d > days[other]) ? j : other));
  else if (days[i] > 1 && days.length > 1) other = (i + 1) % days.length;
  if (other < 0) return days;
  return days.map((d, j) => (j === i ? d + by : j === other ? d - by : d));
}

/** No place has more than one day over another: how days nobody has set look, in whatever order the places are now. */
export const sharedEvenly = (days: number[]): boolean => !days.length || Math.max(...days) - Math.min(...days) <= 1;

/**
 * The places with their days for a trip of `total` days, after a place was added, moved or taken out, or the dates
 * changed. The days are shared evenly until a person sets them (`byHand`); then as little as possible changes.
 */
export function shareDays<T extends PlaceStay>(stays: T[], total: number, byHand: boolean): T[] {
  const now = stays.map((x) => x.days);
  const fit = byHand ? fitDays(now, total) : evenDays(stays.length, total);
  return fit.every((d, i) => d === now[i]) ? stays : stays.map((x, i) => (x.days === fit[i] ? x : { ...x, days: fit[i] }));
}

/** "Day 1", "Days 1 to 2" */
export const daysWords = (from: number, to: number): string => spanLabel(from, to).replace("–", " to ");

/** The months to offer above a calendar, as [year, month]: a year back and a year and a half ahead, and further once somebody goes there. */
export function calendarMonths(today: string, seen: string[]): [number, number][] {
  const n = (iso: string) => {
    const d = parseISODate(iso);
    return d.getFullYear() * 12 + d.getMonth();
  };
  const at = seen.map(n);
  const lo = Math.min(n(today) - 12, ...at.map((m) => m - 3));
  const hi = Math.max(n(today) + 18, ...at.map((m) => m + 3));
  return Array.from({ length: hi - lo + 1 }, (_, i) => [Math.floor((lo + i) / 12), (lo + i) % 12]);
}

/** The last day of a trip of `days` days that starts on `start` */
export const lastDay = (start: string, days: number): string => toISODate(addDays(parseISODate(start), Math.max(1, days) - 1));

/**
 * What a sight is, short enough for its card: "Buddhist temple in Kyoto, Japan" → "Buddhist temple". The card
 * already stands under the place's name. A line that starts with the place is left as it is.
 */
export function shortAbout(about: string): string {
  const s = about.trim();
  const cut = s.search(/,?\s(?:in|near|at)\s(?:the\s)?\p{Lu}/u);
  const out = cut > 3 ? s.slice(0, cut) : s;
  return out ? out[0].toUpperCase() + out.slice(1) : "";
}

/**
 * Two places close together know the same sights. Each one is offered once, under the place it is nearest to.
 * `places` in route order; a list that is not there yet leaves the others as they are.
 */
export function ownSights<T extends PickedPlace>(places: { id: string; at: LatLng | null }[], lists: Record<string, T[]>): Record<string, T[]> {
  const best = new Map<string, { id: string; km: number }>();
  for (const p of places)
    for (const s of lists[p.id] ?? []) {
      const km = p.at ? haversineKm(p.at, s.at) : Infinity;
      const was = best.get(s.title);
      if (!was || km < was.km) best.set(s.title, { id: p.id, km });
    }
  return Object.fromEntries(places.filter((p) => lists[p.id]).map((p) => [p.id, lists[p.id].filter((s) => best.get(s.title)!.id === p.id)]));
}

/**
 * The new trip's days with the ticked sights on them: each place's sights within its own days.
 * `mode` is lib/arrange.ts's: spread over the days, or all on the first one to be moved by hand.
 */
export function daysWithSights(days: Day[], stays: PlaceStay[], picked: Record<string, PickedPlace[]>, mode: ArrangeMode): Day[] {
  if (stays.length < 2) {
    const all = stays.length ? (picked[stays[0].id] ?? []) : Object.values(picked).flat();
    return all.length ? addPlaces(days, all, mode).days : days;
  }
  return toDestinations(stays).reduce((list, d) => (picked[d.id]?.length ? addPlaces(list, picked[d.id], mode, { from: d.fromDay, to: d.toDay }).days : list), days);
}

const many = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * Where a new trip's sights are, in words: "1 sight on day 1", "3 sights on days 1 and 3", "4 sights spread over
 * 4 days", or "over 3 of 7 days" when some days have none. Counted from the days as they were saved.
 */
export function sightsLine(days: Pick<Day, "stops">[], spread: boolean): string {
  const used = days.flatMap((d, i) => (d.stops.length ? [i + 1] : []));
  const n = days.reduce((a, d) => a + d.stops.length, 0);
  if (!n) return "Add stops whenever you like";
  if (used.length === 1) return `${many(n, "sight")} on day ${used[0]}`;
  if (spread) return `${many(n, "sight")} spread over ${used.length === days.length ? "" : `${used.length} of `}${days.length} days`;
  return `${many(n, "sight")} on days ${used.slice(0, -1).join(", ")} and ${used[used.length - 1]}`;
}

import { roadFor } from "./roads";
import { altitudeFromText, hikeSeconds } from "./routing/estimate";
import { legKind } from "./routing/kinds";
import { photoPlace } from "../components/trip/placeName";
import { leavingBy } from "./planWords";
import { dayClocks } from "./tripClock";
import { arrivalMode, isAirport, isStation, OFF_ROAD, isRoadMode, legMode, type TravelMode } from "./travel";
import type { Day, LatLng, Leg, Stop, Trip } from "./types";
import { fmtDistance, getDistanceUnit, type DistanceUnit } from "./units";
import { haversineKm } from "./haversine";
import { going } from "./skipped";
import { askPlaces } from "./placeServer";

export { haversineKm };

/**
 * Route maths for the itinerary. Legs the group typed in win; then the road
 * route fetched for the pair (roads.ts); otherwise a stop pair with coordinates
 * gets a straight-line estimate scaled for Indian highways. Estimates are always
 * labelled "≈" in the UI. A leg that is not a drive (a flight, a train, a boat, a walk: see
 * travel.ts) never uses the road route: it gets its own straight-line guess.
 */

export const ROAD_FACTOR = 1.3;
export const AVG_KMH = 45;


export interface LegInfo extends Leg {
  estimated: boolean;
  /** Measured along the real road (router) */
  road?: boolean;
  /** A guessed hop under 1 km (its `km` is 0): its length, so a day of short walks in one city still adds up */
  short?: number;
  /**
   * The distance can't be right for the time between the two stops (a pin is
   * probably on the wrong place). The UI asks to check the pin instead of
   * showing the number, and the day's total leaves it out.
   */
  suspect?: boolean;
  /** How the group travels this leg, when the plan says (travel.ts). Not set: taken as a drive. */
  mode?: TravelMode;
  /** The minutes are the organiser's own (Stop.legTime): they can be shown whatever the km is */
  timeTyped?: boolean;
  /** The minutes come from the walking rule (lib/routing/estimate.ts): a trek's hours, always shown as "about" */
  rule?: boolean;
  /** Metres climbed and descended on a walk or trek routed on foot */
  up?: number;
  down?: number;
}

/** Fastest believable average by road, stop time included. */
export const MAX_ROAD_KMH = 140;
/** With no times to go by, a longer hop within one day is taken as a wrong pin. */
export const MAX_UNTIMED_KM = 700;

const hm = (t: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** The same by train, station to station, and by air */
export const MAX_TRAIN_KMH = 350;
export const MAX_AIR_KMH = 1100;
const MAX_UNTIMED_TRAIN_KM = 3000;

/**
 * How the group may have come from a to b, by what the stops themselves are: an airport's name, a train's, the import's
 * own word. A note ("near the airport") says nothing about it, and hid pins 12,000 km away.
 */
function fastest(a: Stop, b: Stop): "air" | "train" | "road" {
  const by = [legMode(a, b), arrivalMode(b), leavingBy(a), a.leg?.mode, b.leg?.at === "to" ? b.leg.mode : null];
  if (by.includes("flight") || isAirport(a) || isAirport(b)) return "air";
  return by.includes("train") || (isStation(a) && isStation(b)) || leavingBy(b) === "train" || by.includes("boat") ? "train" : "road";
}

/**
 * The import marks a time the plan didn't give ("⏱️ Time estimated", "⏱️ No time in the plan": lib/import/apply.ts).
 * Such a time only keeps the stop's place in the day: the AI spaces them an hour apart, whatever the distance.
 */
const GUESSED_TIME = /time estimated|no time in the plan/i;
export const timeIsGuessed = (s: Pick<Stop, "chips" | "said">): boolean => !!s.said || (s.chips ?? []).some((c) => GUESSED_TIME.test(c.text));

/**
 * True when km between a and b can't be covered in the time between them, by road or the way these stops are reached.
 * Only times the plan really gave are held against the km. With a guessed time on either stop the speed
 * says nothing (Nagpur 09:00 to Chandrapur "10:00", 197 km, is a real drive, and was hidden from the day's
 * km as a wrong pin), so the leg is judged as if it had no times: by distance alone.
 */
export function legLooksWrong(a: Stop, b: Stop, km: number): boolean {
  if (km <= 0) return false;
  const by = fastest(a, b);
  const from = hm(a.time);
  const to = hm(b.time);
  // Two clocks: what the plan's times say about the way is the real time between them
  const clocks = dayClocks([a, b]);
  const minutes = from !== null && to !== null ? to - from + (clocks ? clocks.get(a)! - clocks.get(b)! : 0) : 0;
  if (minutes > 0 && !timeIsGuessed(a) && !timeIsGuessed(b)) return km / (minutes / 60) > { air: MAX_AIR_KMH, train: MAX_TRAIN_KMH, road: MAX_ROAD_KMH }[by];
  return km > { air: Infinity, train: MAX_UNTIMED_TRAIN_KM, road: MAX_UNTIMED_KM }[by];
}

/** The organiser's own time for the leg from a to b ("6 h" for a trek day), while b is still the next stop. */
export function typedLegMinutes(a: Pick<Stop, "legTime">, b: Pick<Stop, "id">): number | null {
  const t = a.legTime;
  return t && t.minutes > 0 && (!t.toStopId || t.toStopId === b.id) ? Math.round(t.minutes) : null;
}

/**
 * The way from stop a to the next stop b: a drive unless the plan says otherwise. The organiser's own
 * time for the leg (Stop.legTime) replaces whatever time Orbit worked out, so every total uses it.
 */
export function legBetween(a: Stop, b: Stop): LegInfo | null {
  const leg = computedLeg(a, b);
  const own = typedLegMinutes(a, b);
  return leg && own !== null ? { ...leg, minutes: own, timeTyped: true, rule: undefined } : leg;
}

/** Minutes for a distance typed without a time */
const minutesFor = (km: number, mode: TravelMode | undefined): number => Math.max(5, Math.round(((km / (mode && mode !== "drive" ? OFF_ROAD[mode].kmh : AVG_KMH)) * 60) / 5) * 5);

function computedLeg(a: Stop, b: Stop): LegInfo | null {
  const mode = legMode(a, b) ?? undefined;
  const typed = a.legOverride;
  if (typed && (!typed.toStopId || typed.toStopId === b.id)) return { km: typed.km, minutes: typed.minutes || minutesFor(typed.km, mode), estimated: false, mode };
  if (!a.coords || !b.coords) return null;
  if (mode && mode !== "drive") {
    // A walk or trek the route server worked out on foot: the real path, with its climb
    const path = mode === "walk" ? roadFor(a, b) : null;
    if (path) return withCheck(a, b, { km: path.km, minutes: path.minutes, estimated: false, road: true, mode, ...(legKind(a, b) === "hike" ? { rule: true } : {}), ...(path.up !== undefined ? { up: path.up, down: path.down ?? 0 } : {}) });
    // Not a drive: the road route would be wrong, so it is a straight-line guess for that way of travelling
    const { factor, kmh } = OFF_ROAD[mode];
    const far = haversineKm(a.coords, b.coords) * factor;
    const km = far >= 10 ? Math.round(far) : Math.round(far * 10) / 10;
    if (km < 1 && mode !== "walk") return { km: 0, minutes: 5, estimated: true, mode };
    let minutes = (far / kmh) * 60;
    const hike = legKind(a, b) === "hike";
    let climb: { up: number; down: number } | null = null;
    if (hike) {
      // A trek: the walking rule, with the climb when both places give their altitude ("Namche Bazaar (3,440m)")
      const from = altitudeFromText(a.placeEn || a.place);
      const to = altitudeFromText(b.placeEn || b.place);
      const rise = from !== null && to !== null ? to - from : 0;
      if (from !== null && to !== null) climb = { up: Math.max(0, rise), down: Math.max(0, -rise) };
      minutes = hikeSeconds({ metres: far * 1000, climb: Math.max(0, rise), descent: Math.max(0, -rise) }) / 60;
    }
    const leg: LegInfo = { km, minutes: Math.max(5, Math.round(minutes / 5) * 5), estimated: true, mode, ...(hike ? { rule: true } : {}), ...(climb ?? {}) };
    return mode === "walk" ? withCheck(a, b, leg) : leg;
  }
  const road = roadFor(a, b);
  if (road) return withCheck(a, b, { km: road.km, minutes: road.minutes, estimated: false, road: true, mode });
  const far = haversineKm(a.coords, b.coords) * ROAD_FACTOR;
  const km = Math.round(far);
  if (km < 1) return { km: 0, short: far, minutes: 5, estimated: true, mode };
  return withCheck(a, b, { km, minutes: Math.max(5, Math.round((km / AVG_KMH) * 60 / 5) * 5), estimated: true, mode });
}

/**
 * True when the leg's time can be shown: a drive (measured, typed or guessed), or any leg whose time the
 * organiser typed. The guessed time of a flight, train, boat or walk is kept for "running late" only.
 */
export function legTimeKnown(leg: LegInfo): boolean {
  return !leg.suspect && leg.minutes > 0 && (isRoadMode(leg.mode) || !leg.estimated || !!leg.timeTyped);
}

/** A leg whose time is on screen: known (above), or a trek's hours from the walking rule, which are shown as "about". */
const legTimeShown = (leg: LegInfo): boolean => legTimeKnown(leg) || (!!leg.rule && !leg.suspect && leg.minutes > 0);

/** "212 km · 4h 30m", "≈ 9 km · about 3h 40m" (a trek, by the walking rule), "≈ 9 km" (no time for a guessed walk or flight), "under 1 km". */
export function fmtLeg(leg: LegInfo, unit: DistanceUnit = getDistanceUnit()): string {
  const far = fmtKm(leg.km, leg.estimated, unit);
  return legTimeShown(leg) && leg.km >= 1 ? `${far} · ${leg.rule ? "about " : ""}${fmtDrive(leg.minutes)}` : far;
}

function withCheck(a: Stop, b: Stop, leg: LegInfo): LegInfo {
  return legLooksWrong(a, b, leg.km) ? { ...leg, suspect: true } : leg;
}

export interface DayRoute {
  /** legs[i] = stop i -> stop i+1 */
  legs: (LegInfo | null)[];
  km: number;
  minutes: number;
  /**
   * Time on the way, when it can be shown for every leg that has a distance: drives, and other legs whose time
   * was typed (legTimeKnown). 0 when one leg's time is only a guess (a flight, a walk): a total that leaves
   * part of the day out would read as the time for all of its km.
   */
  travelMinutes: number;
  /** The same with a trek's hours by the walking rule counted in. Only set when there are some: show it as "about". */
  aboutMinutes?: number;
  estimated: boolean;
  known: boolean;
  /** Pins that look wrong: the km to them and from them are left out, and the way past them is counted instead */
  suspect: number;
  /** Which stops they are, by id */
  wrong: string[];
  /** Places of the day that are not on the map yet: the km to them are missing */
  unpinned: number;
  /** The plan's own drives with stops on the way, from stop `from` to stop `to`: each counts once, in place of the legs in it */
  drives: { from: number; to: number; km: number; minutes: number }[];
}

/** The plan's drives that run past one stop or more, while the stop each ends at still comes later that day. */
export function planDrives(stops: Pick<Stop, "id" | "drive">[]): DayRoute["drives"] {
  const out: DayRoute["drives"] = [];
  let done = 0;
  stops.forEach((s, i) => {
    if (!s.drive || i < done) return;
    const to = stops.findIndex((x) => x.id === s.drive!.toStopId);
    if (to <= i) return;
    out.push({ from: i, to, km: s.drive.km, minutes: s.drive.minutes });
    done = to;
  });
  return out;
}

/**
 * The stops of a day whose pins can't be right, by index. A pin in the wrong place spoils the way to it and the way from
 * it; the one to blame is the stop without which the rest of the day fits (of two, the one that sends the group the
 * longer way round; between two stops that is all there is, the second).
 */
export function wrongPins(stops: Stop[], skip: (i: number) => boolean = () => false): Set<number> {
  const wrong = new Set<number>();
  let left = stops.flatMap((s, i) => (s.coords ? [i] : []));
  const free = (i: number, j: number) => Array.from({ length: j - i }, (_, k) => i + k).every((k) => !skip(k));
  const legsOf = (list: number[]) => list.slice(1).map((j, k) => ({ i: list[k], j, leg: free(list[k], j) ? legBetween(stops[list[k]], stops[j]) : null }));
  const bad = (list: number[]) => legsOf(list).filter((l) => l.leg?.suspect);
  for (let now = bad(left); now.length; now = bad(left)) {
    const suspects = [...new Set(now.flatMap((l) => [l.i, l.j]))].map((i) => {
      const rest = left.filter((x) => x !== i);
      return { i, rest, bad: bad(rest).length, km: legsOf(rest).reduce((t, l) => t + (l.leg?.km ?? 0), 0) };
    });
    suspects.sort((a, b) => a.bad - b.bad || a.km - b.km || b.i - a.i);
    wrong.add(suspects[0].i);
    left = suspects[0].rest;
  }
  return wrong;
}

export function dayRoute(stops: Stop[]): DayRoute {
  const drives = planDrives(stops);
  const inDrive = (i: number) => drives.some((d) => i >= d.from && i < d.to);
  const legs: (LegInfo | null)[] = [];
  let km = 0;
  let minutes = 0;
  let travelMinutes = 0;
  let timeUnknown = false;
  let about = 0;
  let ruled = false;
  let aboutUnknown = false;
  let estimated = false;
  let known = false;
  const wrong = wrongPins(stops, inDrive);
  for (let i = 0; i < stops.length - 1; i++) {
    const way = legBetween(stops[i], stops[i + 1]);
    const off = wrong.has(i) || wrong.has(i + 1);
    // A way the organiser typed holds whatever the pins say
    const typed = way && !way.estimated && !way.road;
    const { suspect: _s, ...plain } = way ?? {};
    const leg = way && (off && !typed ? { ...way, suspect: true } : way.suspect ? (plain as LegInfo) : way);
    legs.push(leg);
    if (inDrive(i)) continue;
    if (leg && !leg.suspect) {
      km += leg.short ?? leg.km;
      minutes += leg.minutes;
      if (legTimeKnown(leg)) travelMinutes += leg.minutes;
      else if (leg.km >= 1) timeUnknown = true;
      if (legTimeShown(leg)) about += leg.minutes;
      else if (leg.km >= 1) aboutUnknown = true;
      ruled ||= !!leg.rule;
      estimated ||= leg.estimated;
      known = true;
    }
  }
  // A stop with no pin has no leg to it or from it, and the day lost both: a 200 km day with one unpinned stop
  // in the middle showed about 5 km. The distance is still there between the pinned stops on either side of it,
  // so that hop is counted once, as an estimate with no time (the stop in between is somewhere along it). A stop
  // whose pin is wrong is no different: one pin in another state took 200 km of real road out of the day.
  let from = -1;
  stops.forEach((s, i) => {
    if (!s.coords || wrong.has(i)) return;
    if (from >= 0 && i - from > 1 && !Array.from({ length: i - from }, (_, k) => from + k).some(inDrive) && legs.slice(from, i).every((l) => !l || l.suspect)) {
      const across = legBetween(stops[from], s);
      if (across && !across.suspect) {
        km += across.short ?? across.km;
        minutes += across.minutes;
        if (across.km >= 1) timeUnknown = aboutUnknown = true;
        estimated = true;
        known = true;
      }
    }
    from = i;
  });
  for (const d of drives) {
    km += d.km;
    minutes += d.minutes;
    if (d.minutes) {
      travelMinutes += d.minutes;
      about += d.minutes;
    } else timeUnknown = aboutUnknown = true;
    known = true;
  }
  // To a tenth, so a day with one 2 mile way says 2 miles too; a guessed distance stays whole
  // Only places: "Dinner, rest" is nowhere on a map, and the organiser's own km need no pin
  const unpinned = stops.filter((s, i) => !s.coords && !(legs[i - 1] || legs[i]) && !(inDrive(i - 1) || inDrive(i)) && mapsName(s)).length;
  return { legs, drives, km: !estimated ? Math.round(km * 10) / 10 : km < 1 ? 0 : Math.round(km), minutes, travelMinutes: timeUnknown ? 0 : travelMinutes, ...(ruled && !aboutUnknown && about > 0 ? { aboutMinutes: about } : {}), estimated, known, suspect: wrong.size, wrong: [...wrong].map((i) => stops[i].id), unpinned };
}

/** "212 km · 4h 30m" for a day or the trip, "about 5h" with a trek in it; the time is left out when none is known. */
export function fmtRoute(r: { km: number; travelMinutes: number; aboutMinutes?: number; estimated: boolean }, unit: DistanceUnit = getDistanceUnit()): string {
  const far = fmtKm(r.km, r.estimated, unit);
  if (r.aboutMinutes && r.km >= 1) return `${far} · about ${fmtDrive(r.aboutMinutes)}`;
  return r.travelMinutes > 0 && r.km >= 1 ? `${far} · ${fmtDrive(r.travelMinutes)}` : far;
}

export function tripRoute(trip: Pick<Trip, "days">, sort: (s: Stop[]) => Stop[]): { km: number; minutes: number; travelMinutes: number; aboutMinutes?: number; stops: number; estimated: boolean; known: boolean } {
  let km = 0;
  let minutes = 0;
  let travelMinutes = 0;
  let stops = 0;
  let estimated = false;
  let known = false;
  let timeUnknown = false;
  let about = 0;
  let ruled = false;
  let aboutUnknown = false;
  for (const d of trip.days) {
    const day = going(d.stops);
    const r = dayRoute(sort(day));
    km += r.km;
    minutes += r.minutes;
    travelMinutes += r.travelMinutes;
    // A day with km but no time to show (a guessed walk or flight in it): then the trip has none either
    if (r.km >= 1 && !r.travelMinutes) timeUnknown = true;
    about += r.aboutMinutes ?? r.travelMinutes;
    ruled ||= !!r.aboutMinutes;
    if (r.km >= 1 && !(r.aboutMinutes ?? r.travelMinutes)) aboutUnknown = true;
    stops += day.length;
    estimated ||= r.estimated;
    known ||= r.known;
  }
  return { km: Math.round(km), minutes, travelMinutes: timeUnknown ? 0 : travelMinutes, ...(ruled && !aboutUnknown && about > 0 ? { aboutMinutes: about } : {}), stops, estimated, known };
}

/**
 * "345 km", "≈ 345 km" for a straight-line guess, and "under 1 km" for stops that are next to each other
 * (never "0 km"). In miles on a device set to miles (units.ts): distances are always stored in km.
 */
export function fmtKm(km: number, estimated = false, unit: DistanceUnit = getDistanceUnit()): string {
  return fmtDistance(km, estimated, unit);
}

export function fmtDrive(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${String(m).padStart(2, "0")}m` : `${h}h`;
}

/** "21.145, 79.0867" or "21.145,79.0867" (as copied from Google Maps). */
export function parseLatLng(input: string): LatLng | null {
  const m = input.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** What a stop asks for on its way there: "Leave for Asifabad" and "To Nashik" are about the town */
const TOWARDS = /^(?:.*?\s)?(?:for|to|towards?)\s+(?=\S)/i;
/**
 * The name to look a stop without a pin up by, or "" when its words name no place ("Dinner, rest"): Google was asked
 * for the way to "Leave for Asifabad" as if there were a place called that.
 */
export function mapsName(s: Pick<Stop, "place"> & Partial<Pick<Stop, "placeEn" | "pinQuery">>): string {
  if (s.pinQuery?.trim()) return s.pinQuery.trim();
  const name = (s.placeEn || s.place).trim();
  const at = photoPlace(name);
  if (at) return at;
  // On the way somewhere: the town it leads to
  const to = /\bon the way\b/i.test(name) || !TOWARDS.test(name) ? "" : name.replace(TOWARDS, "");
  return to ? photoPlace(to) : "";
}

function where(s: Pick<Stop, "place" | "coords">): string {
  return s.coords ? `${s.coords.lat},${s.coords.lng}` : s.place;
}

export function mapsPlaceUrl(s: Pick<Stop, "place" | "coords">): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where(s))}`;
}

/**
 * The way to a stop in Google Maps, from where the phone is: what "Navigate" opens. Null when the stop has no pin and
 * its words name no place, so there is nowhere to send anyone.
 */
export function navigateUrl(s: Pick<Stop, "place" | "coords"> & Partial<Pick<Stop, "placeEn" | "pinQuery">>): string | null {
  const to = s.coords ? where(s) : mapsName(s);
  return to ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}` : null;
}

/** Google Maps' word for a way of travelling. It has none for a flight: Google then picks for itself. */
export function mapsTravelMode(mode: TravelMode | null | undefined): "driving" | "walking" | "transit" | null {
  if (isRoadMode(mode)) return "driving";
  if (mode === "walk") return "walking";
  return mode === "flight" ? null : "transit";
}

const travelParam = (mode: TravelMode | null | undefined) => {
  const t = mapsTravelMode(mode);
  return t ? `&travelmode=${t}` : "";
};

/** Directions from one stop to the next, by the way the group travels that leg (a drive when the plan doesn't say). Null when the next one is no place on a map. */
export function mapsDirectionsUrl(from: Pick<Stop, "place" | "coords">, to: Pick<Stop, "place" | "coords">, mode?: TravelMode | null): string | null {
  const spot = (s: Pick<Stop, "place" | "coords">) => (s.coords ? where(s) : mapsName(s));
  if (!spot(to)) return null;
  // A start nobody can name is left to Google: it takes where the phone is
  return `https://www.google.com/maps/dir/?api=1${spot(from) ? `&origin=${encodeURIComponent(spot(from))}` : ""}&destination=${encodeURIComponent(spot(to))}${travelParam(mode)}`;
}

/** Google Maps takes at most this many stops between the first and the last. */
export const MAX_WAYPOINTS = 9;

/** A day's Google Maps link: the address, and whether it covers the whole day or only the part Google can draw. */
export interface DayLink {
  url: string;
  whole: boolean;
  /** How many stops the link holds */
  stops: number;
}

/**
 * One Google Maps link for a day: from its first pinned stop to its last, through the ones between, in order.
 * It starts at the first stop, not at the phone: Orbit never reads the phone's location. Stops with no pin are
 * left out (a name alone could land anywhere). Google can't draw a flight, so a day with one links its longest
 * stretch on the ground (the later one when two tie) and says it is not the whole day. Null when no stretch
 * has two pinned stops. A day with more stops than Google takes keeps the first, the last and an even pick of
 * the rest.
 */
export function mapsDayLink(dayStops: Stop[]): DayLink | null {
  const stops = going(dayStops);
  const runs: Stop[][] = [[]];
  stops.forEach((s, i) => {
    if (i > 0 && legMode(stops[i - 1], s) === "flight") runs.push([]);
    if (s.coords) runs[runs.length - 1].push(s);
  });
  const pinned = runs.reduce((best, r) => (r.length >= best.length ? r : best));
  if (pinned.length < 2) return null;
  let between = pinned.slice(1, -1);
  if (between.length > MAX_WAYPOINTS) between = Array.from({ length: MAX_WAYPOINTS }, (_, i) => between[Math.round((i * (between.length - 1)) / (MAX_WAYPOINTS - 1))]);
  const travel = dayMapsTravel(pinned);
  const via = between.length ? `&waypoints=${encodeURIComponent(between.map(where).join("|"))}` : "";
  const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(where(pinned[0]))}&destination=${encodeURIComponent(where(pinned[pinned.length - 1]))}${via}${travel ? `&travelmode=${travel}` : ""}`;
  return { url, whole: runs.length === 1, stops: between.length + 2 };
}

export const mapsDayUrl = (stops: Stop[]): string | null => mapsDayLink(stops)?.url ?? null;

/** Google's word for a day's link: the one every leg shares, else driving if any leg is a drive, else Google's own pick (null). */
export function dayMapsTravel(stops: Stop[]): "driving" | "walking" | "transit" | null {
  const modes = stops.slice(0, -1).map((s, i) => legMode(s, stops[i + 1]));
  const asked = modes.map(mapsTravelMode);
  if (asked.every((m) => m === asked[0])) return asked[0] ?? null;
  return modes.some(isRoadMode) ? "driving" : null;
}

export interface PlaceHit {
  label: string;
  detail: string;
  coords: LatLng;
  /** OpenStreetMap class, e.g. "place:town" or "amenity:place_of_worship" */
  kind?: string;
  /** Every part of its address: quarter, town, district, state, country */
  area?: string;
  /** Where the search itself put it: the best known first, as far as it can tell. For a trip's places, which are put in another order. */
  order?: number;
}

/** How town-like a result is, for a trip's places: towns and cities first, then villages, regions, the rest. */
const TOWN_RANK: Record<string, number> = { city: 0, town: 0, municipality: 0, village: 1, state: 2, region: 2, province: 2, county: 2, district: 2, island: 2, archipelago: 2, suburb: 3, quarter: 3, neighbourhood: 4, hamlet: 4 };

function townRank(h: PlaceHit): number {
  const [key, value] = (h.kind ?? "").split(":");
  if (key === "place") return TOWN_RANK[value] ?? 3;
  if (key === "boundary") return 2;
  return 5;
}

/** Answers already fetched this session, so retyping or going back to a word is instant */
const searchCache = new Map<string, PlaceHit[]>();
const MAX_CACHED = 300;

/** Only places inside a square round a point */
export interface Within {
  at: LatLng;
  km: number;
}

const degrees = ({ at, km }: Within) => {
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.max(0.1, Math.cos((at.lat * Math.PI) / 180)));
  return [at.lng - dLng, at.lat - dLat, at.lng + dLng, at.lat + dLat].map((n) => n.toFixed(3)).join(",");
};

function cacheKey(q: string, near: LatLng | null | undefined, towns: boolean, within?: Within): string {
  return `${towns ? "t" : "a"}|${q.trim().toLowerCase()}|${within ? degrees(within) : near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ""}`;
}

/** Results for this text that were already fetched (no network), or undefined. */
export function cachedPlaces(query: string, near?: LatLng | null, opts: { towns?: boolean; within?: Within } = {}): PlaceHit[] | undefined {
  const direct = parseLatLng(query);
  if (direct) return [{ label: `${direct.lat.toFixed(5)}, ${direct.lng.toFixed(5)}`, detail: "Coordinates", coords: direct }];
  return searchCache.get(cacheKey(query, near, !!opts.towns, opts.within));
}

/** Turns Photon's answer into hits: duplicates dropped, and for a trip's places, towns first. */
export function placeHits(json: { features?: { geometry?: { coordinates?: [number, number] }; properties?: Record<string, string | undefined> }[] }, towns: boolean): PlaceHit[] {
  const hits: PlaceHit[] = [];
  const seen = new Map<string, number>();
  for (const f of json.features ?? []) {
    const c = f.geometry?.coordinates;
    const p = f.properties ?? {};
    if (!c || !p.name) continue;
    const detail = [p.city ?? p.county ?? p.district, p.state, p.country].filter((x) => x && x !== p.name).join(", ");
    const key = `${p.name}|${detail}`.toLowerCase();
    const hit: PlaceHit = { label: p.name, detail, coords: { lat: c[1], lng: c[0] }, kind: p.osm_key ? `${p.osm_key}:${p.osm_value ?? ""}` : undefined, area: [p.locality, p.district, p.city, p.county, p.state, p.country].filter(Boolean).join(", ") };
    const twin = seen.get(key);
    // A town, its station and its district read the same: the town itself
    if (twin !== undefined) {
      if (!/^place/.test(hits[twin].kind ?? "") && /^place/.test(hit.kind ?? "")) hits[twin] = hit;
      continue;
    }
    seen.set(key, hits.length);
    hits.push(hit);
  }
  if (towns) hits.forEach((h, i) => (h.order = i));
  if (towns) hits.sort((a, b) => townRank(a) - townRank(b));
  return hits;
}

/**
 * Place search in OpenStreetMap's data, by the server lib/placeServer.ts names (Photon, free, no key). Online only;
 * typing "lat, lng" works offline. `towns` puts towns and cities first (a trip's places). `within` looks in one area
 * only. `own`: Orbit looks by itself, so it waits for what people type.
 */
export async function searchPlaces(query: string, near?: LatLng | null, signal?: AbortSignal, opts: { towns?: boolean; within?: Within; own?: boolean } = {}): Promise<PlaceHit[]> {
  const known = cachedPlaces(query, near, opts);
  if (known) return known;
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({ q, limit: opts.towns ? "8" : opts.own ? "10" : "6", lang: "en" });
  const bias = opts.within?.at ?? near;
  if (bias) {
    params.set("lat", String(bias.lat));
    params.set("lon", String(bias.lng));
  }
  if (opts.within) params.set("bbox", degrees(opts.within));
  const hits = placeHits((await askPlaces(params, { signal, typed: !opts.own })) as Parameters<typeof placeHits>[0], !!opts.towns);
  searchCache.set(cacheKey(query, near, !!opts.towns, opts.within), hits);
  if (searchCache.size > MAX_CACHED) searchCache.delete(searchCache.keys().next().value!);
  return hits;
}

/** Farther than this from the day's stops a place found by its name is most likely another one */
export const NEAR_KM = 200;

/** Search results in the order that helps on a day of a trip: what is near, the nearest first, and apart from it what is far, as the search ranked it. */
export function nearFirst<H extends Pick<PlaceHit, "label" | "coords">>(hits: H[], kmTo: (at: LatLng) => number): { near: { hit: H; km: number }[]; far: { hit: H; km: number }[] } {
  const seen = new Set<string>();
  const all = hits.flatMap((hit) => {
    const key = `${hit.label.toLowerCase()}|${hit.coords.lat.toFixed(3)},${hit.coords.lng.toFixed(3)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ hit, km: kmTo(hit.coords) }];
  });
  return { near: all.filter((x) => x.km < NEAR_KM).sort((a, b) => a.km - b.km), far: all.filter((x) => x.km >= NEAR_KM) };
}

/** The most recent stop (with coords) before day `dayIdx` — to bias place search near the route. */
export function nearestKnownCoords(days: Day[], dayIdx: number): LatLng | null {
  for (let i = Math.min(dayIdx, days.length - 1); i >= 0; i--) {
    const withCoords = days[i].stops.filter((s) => s.coords);
    if (withCoords.length) return withCoords[withCoords.length - 1].coords!;
  }
  return null;
}

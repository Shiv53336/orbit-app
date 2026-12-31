import { sortStops } from "./dates";
import { dayRoute, legBetween, tripRoute, type DayRoute, type LegInfo } from "./geo";
import { dayLegs, decodePolyline, legLine, morningFrom, roadFor, roadToCome, type DayLeg } from "./roads";
import { hikeSeconds, unpackProfile } from "./routing/estimate";
import { legKind } from "./routing/kinds";
import { distances, heightAt, metresBetween, placesAlong, pointAlong, pointsOf, profileOfTrack, type DayTrack, type HeightProfile } from "./track";
import type { Day, LatLng, Stop, Trip } from "./types";
import { going } from "./skipped";

/**
 * What a day adds up to, for the map: distance, hours, climb, the line to draw and the height graph.
 *
 * A day with the organiser's own track uses it in place of the router's line wherever the track passes
 * both ends of a leg; the day's other legs (the drive to the trailhead) stay as they are and are added on.
 *
 * Hours are "about" when any part of them comes from the walking rule (lib/routing/estimate.ts) or from a
 * recording: a recording is how long the person who made it walked, not how long this group will take.
 */

/** A stop this close to the track counts as on it: pins and recordings are rarely on the same metre */
export const ON_TRACK_M = 1000;

/** Metres from a point to the nearest part of a line */
export function metresToLine(p: LatLng, line: LatLng[]): number {
  const kx = Math.cos((p.lat * Math.PI) / 180) * 111_320;
  const ky = 110_574;
  let best = Infinity;
  const at = (q: LatLng) => [(q.lng - p.lng) * kx, (q.lat - p.lat) * ky] as const;
  if (line.length === 1) return Math.hypot(...at(line[0]));
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = at(line[i - 1]);
    const [bx, by] = at(line[i]);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** The legs the track stands in for, as "from|to" stop ids */
function coveredLegs(stops: Stop[], line: LatLng[]): Set<string> {
  const near = new Map(stops.filter((s) => s.coords).map((s) => [s.id, metresToLine(s.coords!, line) <= ON_TRACK_M]));
  const out = new Set<string>();
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, b] = [stops[i], stops[i + 1]];
    const kind = legKind(a, b);
    if (kind === "flight" || kind === "train" || kind === "boat") continue;
    if (near.get(a.id) && near.get(b.id)) out.add(`${a.id}|${b.id}`);
  }
  return out;
}

export type DayLine = Pick<DayLeg, "line" | "dashed" | "guess"> & Partial<Pick<DayLeg, "from" | "to">>;

/** The lines to draw for a day: its own track where it has one, else each leg as lib/roads.ts gives it. */
export function dayLines(day: Pick<Day, "stops" | "track">): DayLine[] {
  const legs = dayLegs(going(day.stops));
  if (!day.track) return legs;
  const line = decodePolyline(day.track.line);
  if (line.length < 2) return legs;
  const covered = coveredLegs(sortStops(going(day.stops)).filter((s) => s.coords), line);
  return [{ line, dashed: false }, ...legs.filter((l) => !covered.has(`${l.from}|${l.to}`))];
}

/** The way from where the group slept to the day's first stop, when that is another place */
export interface MorningLeg {
  from: Stop;
  to: Stop;
  leg: LegInfo;
  line: DayLeg;
}

/**
 * Day 1 ends in Chandrapur and Day 2 starts in Karimnagar: the 230 km between them are on neither day's list. They belong to
 * the day that starts with them. The times say nothing here (a night lies between), so only the distance is held against
 * what can be; null when it can't be right, or when the day starts where the last one ended.
 */
export function morningLeg(days: Pick<Day, "stops">[], dayIdx: number): MorningLeg | null {
  const from = morningFrom(days, dayIdx);
  const to = from && sortStops(going(days[dayIdx].stops)).find((s) => s.coords);
  if (!from || !to) return null;
  const leg = legBetween({ ...from, time: "", legOverride: null, legTime: null }, { ...to, time: "" });
  return leg && !leg.suspect && leg.km >= 1 ? { from, to, leg, line: legLine(from, to) } : null;
}

/** A day's totals with the way from last night's place counted in */
export function totalsWith(r: DayRoute, morning: MorningLeg | null): DayRoute {
  if (!morning) return r;
  const { leg } = morning;
  const km = r.km + leg.km;
  const own = dayTimeOf(leg);
  const time = (had: number) => (own && (had > 0 || r.km < 1) ? had + own.minutes : 0);
  return {
    ...r,
    km: r.estimated || leg.estimated ? Math.round(km) : Math.round(km * 10) / 10,
    minutes: r.minutes + leg.minutes,
    travelMinutes: own?.about ? 0 : time(r.travelMinutes),
    ...(r.aboutMinutes || own?.about ? { aboutMinutes: time(r.aboutMinutes ?? r.travelMinutes) || undefined } : {}),
    estimated: r.estimated || leg.estimated,
    known: true,
  };
}

/** What a day of the trip adds up to, the way from last night's place included */
export const dayTotalsIn = (days: Pick<Day, "stops" | "track">[], dayIdx: number): DayRoute => totalsWith(dayTotals(days[dayIdx]), morningLeg(days, dayIdx));

/** A leg whose distance is the one every page has: null while it is a guess and its road is still to come. */
export const settledLeg = (leg: LegInfo | null | undefined, from: Stop, to: Stop): LegInfo | null => (leg && !(leg.estimated && !leg.suspect && roadToCome(from, to)) ? leg : null);

/**
 * A distance on a page that is open while its roads are fetched (`coming`). A guess is not shown then, but it keeps the
 * place of the distance it stands for (`wait`: drawn, and not seen), written as that one will be: arriving later, it
 * added a line to the day's card, and every stop under it moved down.
 */
export const heldKm = (d: { km: number; estimated: boolean }, coming: boolean): { km: number; estimated: boolean; wait: boolean } => {
  const wait = coming && d.estimated;
  return { km: d.km, estimated: d.estimated && !wait, wait };
};

/** The same for a whole day: whether part of what dayTotalsIn counts is a guess whose road is still to come. */
export function roadsToCome(days: Pick<Day, "stops" | "track">[], dayIdx: number): boolean {
  const total = dayTotalsIn(days, dayIdx);
  if (!total.estimated) return false;
  const stops = sortStops(going(days[dayIdx].stops));
  const morning = morningLeg(days, dayIdx);
  return total.legs.some((leg, i) => !!leg && !settledLeg(leg, stops[i], stops[i + 1])) || (!!morning && !settledLeg(morning.leg, morning.from, morning.to));
}

/** Hours for the stretch the track covers: the organiser's own first, then the recording's, then the walking rule. */
function trackTime(track: DayTrack, legs: (LegInfo | null)[], onFoot: boolean): { minutes: number; about: boolean } | null {
  const own = legs.length > 0 && legs.every((l) => l && (l.timeTyped || (!l.estimated && !l.road)));
  if (own) return { minutes: legs.reduce((t, l) => t + l!.minutes, 0), about: false };
  if (track.minutes) return { minutes: track.minutes, about: true };
  if (!onFoot) return null;
  const p = profileOfTrack(track);
  const seconds = hikeSeconds({ metres: track.km * 1000, profile: p ? p.d.map((at, i) => ({ at, height: p.h[i] })) : undefined, climb: track.up, descent: track.down });
  return { minutes: Math.max(5, Math.round(seconds / 300) * 5), about: true };
}

/** A day's totals for the words under it (lib/geo.ts fmtRoute), with its own track counted in place of the legs it covers. */
export function dayTotals(day: Pick<Day, "stops" | "track">): DayRoute {
  const stops = sortStops(going(day.stops));
  const plain = dayRoute(stops);
  if (!day.track) return plain;
  const covered = coveredLegs(stops, decodePolyline(day.track.line));
  const isCovered = (i: number) => covered.has(`${stops[i].id}|${stops[i + 1].id}`);
  const inside = plain.legs.filter((_, i) => isCovered(i));
  const rest = plain.legs.filter((_, i) => !isCovered(i));
  const kinds = plain.legs.map((_, i) => (isCovered(i) ? legKind(stops[i], stops[i + 1]) : null)).filter(Boolean);
  // With no leg to say how it is travelled, a file with a climb of its own is taken to be a walk
  const onFoot = kinds.length ? kinds.some((k) => k === "hike" || k === "walk") : !!day.track.up;
  const time = trackTime(day.track, inside, onFoot);
  let km = day.track.km;
  let minutes = time?.minutes ?? 0;
  let about = !!time?.about;
  let known = !!time;
  let estimated = false;
  for (const leg of rest) {
    if (!leg) continue;
    if (leg.suspect) continue;
    km += leg.short ?? leg.km;
    estimated ||= leg.estimated;
    const alone = dayTimeOf(leg);
    if (alone === null) known &&= leg.km < 1;
    else {
      minutes += alone.minutes;
      about ||= alone.about;
    }
  }
  const round = km >= 100 ? Math.round(km) : Math.round(km * 10) / 10;
  return { legs: plain.legs, drives: [], km: round, minutes, travelMinutes: known && !about ? minutes : 0, ...(known && about ? { aboutMinutes: minutes } : {}), estimated, known: true, suspect: plain.suspect, wrong: plain.wrong, unpinned: 0 };
}

/** One leg's time when it can be shown (see legTimeKnown in lib/geo.ts); null when it is only a guess for a flight or a walk */
function dayTimeOf(leg: LegInfo): { minutes: number; about: boolean } | null {
  if (leg.rule) return { minutes: leg.minutes, about: true };
  if (leg.minutes > 0 && (!leg.estimated || leg.timeTyped || !leg.mode || leg.mode === "drive")) return { minutes: leg.minutes, about: false };
  return null;
}

/** The whole trip's totals, with every day's own track counted. */
export function tripTotals(trip: Pick<Trip, "days">): ReturnType<typeof tripRoute> {
  const plain = tripRoute(trip, sortStops);
  const mornings = trip.days.map((_, i) => morningLeg(trip.days, i));
  if (!trip.days.some((d) => d.track) && !mornings.some(Boolean)) return plain;
  const days = trip.days.map((d, i) => totalsWith(dayTotals(d), mornings[i]));
  const about = days.some((d) => d.aboutMinutes);
  const unknown = days.some((d) => d.km >= 1 && !(d.aboutMinutes ?? d.travelMinutes));
  const minutes = days.reduce((t, d) => t + (d.aboutMinutes ?? d.travelMinutes), 0);
  return {
    km: Math.round(days.reduce((t, d) => t + d.km, 0)),
    minutes: days.reduce((t, d) => t + d.minutes, 0),
    travelMinutes: unknown || about ? 0 : minutes,
    ...(about && !unknown ? { aboutMinutes: minutes } : {}),
    stops: plain.stops,
    estimated: days.some((d) => d.estimated),
    known: days.some((d) => d.known),
  };
}

export interface DayHeights {
  /** Where the line comes from: the organiser's own track, or the way a server worked out on foot */
  from: "track" | "route";
  profile: HeightProfile;
  /** The line the graph runs along, for the marker that moves on the map */
  points: LatLng[];
  startName?: string;
  endName?: string;
  places: { d: number; name: string }[];
}

export interface DayClimb {
  up: number;
  down: number;
}

/** Metres climbed and descended on the day's own track, or on its walks when every one of them has a climb. */
export function dayClimb(day: Pick<Day, "stops" | "track">): DayClimb | null {
  if (day.track) return day.track.up !== undefined ? { up: day.track.up, down: day.track.down ?? 0 } : null;
  const stops = sortStops(going(day.stops));
  const foot = dayRoute(stops).legs.filter((_, i) => ["walk", "hike"].includes(legKind(stops[i], stops[i + 1])));
  if (!foot.length || foot.some((l) => !l || l.up === undefined || l.suspect)) return null;
  return { up: foot.reduce((t, l) => t + l!.up!, 0), down: foot.reduce((t, l) => t + (l!.down ?? 0), 0) };
}

/** The day's height graph: along its own track, else along its longest run of walks that a server routed with heights. */
export function dayHeights(day: Pick<Day, "stops" | "track">, name: (s: Stop) => string): DayHeights | null {
  const stops = sortStops(going(day.stops)).filter((s) => s.coords);
  if (day.track) {
    const profile = profileOfTrack(day.track);
    if (!profile) return null;
    const points = pointsOf(day.track);
    const places = placesAlong(points, stops.map((s) => ({ name: name(s), ...s.coords! })));
    const total = profile.d[profile.d.length - 1];
    const edge = Math.max(300, total * 0.05);
    return { from: "track", profile, points, places, startName: places.find((p) => p.d <= edge)?.name, endName: [...places].reverse().find((p) => p.d >= total - edge)?.name };
  }
  let best: DayHeights | null = null;
  let run: DayHeights | null = null;
  const length = (h: DayHeights) => h.profile.d[h.profile.d.length - 1];
  const close = () => {
    if (run && (!best || length(run) > length(best))) best = run;
    run = null;
  };
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, b] = [stops[i], stops[i + 1]];
    const kind = legKind(a, b);
    const road = kind === "walk" || kind === "hike" ? roadFor(a, b) : null;
    const profile = unpackProfile(road?.profile);
    if (!road || profile.length < 2) {
      close();
      continue;
    }
    run ??= { from: "route", profile: { d: [], h: [] }, points: [], startName: name(a), places: [{ d: 0, name: name(a) }] };
    const from: number = run.profile.d.length ? length(run) : 0;
    for (const p of profile) {
      if (run.profile.d.length && p.at === 0) continue;
      run.profile.d.push(from + p.at);
      run.profile.h.push(p.height);
    }
    run.points.push(...decodePolyline(road.line).slice(run.points.length ? 1 : 0));
    run.endName = name(b);
    run.places.push({ d: length(run), name: name(b) });
  }
  close();
  return best;
}

/** Farther than this from the line and someone is not on it (metres) */
export const ON_PATH_M = 200;

export interface OnTheWay {
  /** Metres from the start of the graph */
  at: number;
  /** The next named place ahead, how far along the path it is, and the walking rule's minutes to it */
  next: { name: string; metres: number; minutes: number } | null;
}

/** Where someone is along the day's path, and what comes next. Null when they are not on it. */
export function onTheWay(h: DayHeights, me: LatLng): OnTheWay | null {
  if (h.points.length < 2 || metresToLine(me, h.points) > ON_PATH_M) return null;
  const d = distances(h.points);
  let best = Infinity;
  let along = 0;
  for (let i = 1; i < h.points.length; i++) {
    const off = metresToLine(me, [h.points[i - 1], h.points[i]]);
    if (off >= best) continue;
    best = off;
    const from = metresBetween(h.points[i - 1], me);
    along = d[i - 1] + Math.min(d[i] - d[i - 1], Math.sqrt(Math.max(0, from * from - off * off)));
  }
  const total = h.profile.d[h.profile.d.length - 1];
  const at = Math.round((along / d[d.length - 1]) * total);
  const ahead = h.places.filter((p) => p.d - at > 100).sort((a, b) => a.d - b.d)[0];
  if (!ahead) return { at, next: null };
  const between = h.profile.d.map((m, i) => ({ at: m, height: h.profile.h[i] })).filter((p) => p.at > at && p.at < ahead.d);
  const profile = [{ at, height: heightAt(h.profile, at) }, ...between, { at: ahead.d, height: heightAt(h.profile, ahead.d) }];
  const minutes = Math.max(5, Math.round(hikeSeconds({ metres: ahead.d - at, profile }) / 300) * 5);
  return { at, next: { name: ahead.name, metres: ahead.d - at, minutes } };
}

/**
 * Where a place on the height graph is on the map. The line that is saved is a little shorter than the
 * path that was measured (its bends are simplified), so the distance is taken as a share of the way.
 */
export function spotOn(h: Pick<DayHeights, "profile" | "points">, metres: number): LatLng | null {
  const total = h.profile.d[h.profile.d.length - 1] - h.profile.d[0];
  if (!(total > 0) || h.points.length < 2) return null;
  const d = distances(h.points);
  return pointAlong(h.points, ((metres - h.profile.d[0]) / total) * d[d.length - 1]);
}

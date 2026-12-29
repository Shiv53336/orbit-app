import { onTheWay, photoPlace, shortPlace } from "@/components/trip/placeName";
import { dayDate, fmtSpan, fmtTime, fmtWeekdayMonthDay, minutesOf, sortStops, toISODate } from "../dates";
import { morningLeg } from "../dayNumbers";
import { dayRoute } from "../geo";
import { greetName, initialOf } from "../names";
import { clockTime, placedAt, takenWall } from "../photoDay";
import { AUTO_TITLE, dayTitle, stopPlace } from "../planText";
import { dayLineWithStops } from "../roads";
import { MEMBER_HEX } from "../theme";
import type { TravelMode } from "../travel";
import type { LatLng, Member, Photo, Stop, Trip, UserId } from "../types";
import { going } from "../skipped";

/**
 * A trip video's storyboard, worked out from the trip alone (no drawing here):
 * which days, stops, legs and photos appear, and when. draw.ts paints a frame
 * for any time t; encode.ts turns frames into an MP4.
 */

export interface VideoPhoto {
  id: string;
  blobKey: string;
  thumbKey: string;
  /** What someone wrote on it, or "" */
  caption: string;
  /** Whose it is, by first name only: the film is shown to strangers. Null for someone no longer on the trip. */
  by: { initial: string; name: string; color: string } | null;
  /** "10:42 AM", or "" */
  time: string;
}

/** The photos taken at one place, shown together */
export interface VideoPhotos {
  /** The place, or "" when none is known */
  name: string;
  /** The stop's number on the day's map, 0 when the film doesn't go there */
  number: number;
  /** "10:00 AM" of the stop, or "" */
  time: string;
  photos: VideoPhoto[];
}

export interface VideoStop {
  id: string;
  name: string;
  /** "HH:mm" */
  time: string;
  coords: LatLng | null;
}

/** The way from the pinned stop before to this one */
export interface VideoLeg {
  mode: TravelMode;
  km: number;
}

export interface VideoDay {
  n: number;
  /** "Wed 2 Dec", or "Day 1" on a trip without dates */
  date: string;
  title: string;
  stops: VideoStop[];
  photos: VideoPhotos[];
  /** The whole day's way (road shapes where fetched, a curve for a flight or a boat) */
  line: LatLng[];
  /** Index into `line` of each stop (same order as stops); -1 when it has no pin */
  at: number[];
  /** Same order as stops: how the group gets there. Null for the day's first pinned stop and for one without a pin. Their km add up to the day's. */
  legs: (VideoLeg | null)[];
  km: number;
  /** A part of the km is a guess: "≈" */
  estimated: boolean;
}

export type Segment =
  | { kind: "title"; t0: number; t1: number }
  | { kind: "day"; t0: number; t1: number; day: number }
  /** Past every pinned stop between the two, too */
  | { kind: "drive"; t0: number; t1: number; day: number; from: number; to: number; km: number }
  | { kind: "arrive"; t0: number; t1: number; day: number; stop: number }
  | { kind: "photos"; t0: number; t1: number; day: number; group: number }
  | { kind: "end"; t0: number; t1: number };

export interface Story {
  tripName: string;
  /** The trip's name, or "Day 1" */
  heading: string;
  /** "2 to 10 December", or the day's own title */
  subtitle: string;
  scope: "trip" | number;
  days: VideoDay[];
  members: { initial: string; color: string; name: string }[];
  totals: {
    km: number;
    estimated: boolean;
    /** Time on the way, 0 when a part of it isn't known */
    minutes: number;
    /** The stops the film goes to or shows photos of */
    stops: number;
    /** The stops on the plan for these days */
    planned: number;
    /** Photos in the film */
    photos: number;
    /** From the first day to the last, those with nothing on them counted */
    days: number;
  };
  segments: Segment[];
  duration: number;
}

export interface StoryOptions {
  scope: "trip" | number;
  photos: boolean;
  /** Most photos per place, the most loved first */
  perStop?: number;
  /** Aim for at most this many seconds */
  maxSeconds?: number;
  /** Whose favourites count first */
  userId?: UserId;
  /** The full plan, when `trip` holds only the stops ticked off: names the places of the other photos */
  plan?: Pick<Trip, "days">;
  /** Names from the plan's English copy */
  en?: boolean;
}

const T = { title: 2.8, day: 1.7, start: 1.3, arrive: 1.0, photo: 1.9, photoIn: 0.5, end: 3.6 };

/** Seconds for a drive: longer drives get more time, within limits. */
export function driveSeconds(km: number): number {
  return Math.max(1.6, Math.min(4.2, 1.3 + km / 60));
}

/** The most loved first, then the reader's own favourites, then as they were taken */
function byLove(photos: Photo[], userId: UserId | undefined, at: (p: Photo) => number): Photo[] {
  const hearts = (p: Photo) => p.favBy?.length ?? 0;
  const mine = (p: Photo) => (userId && p.favBy?.includes(userId) ? 1 : 0);
  return [...photos].sort((a, b) => hearts(b) - hearts(a) || mine(b) - mine(a) || at(a) - at(b));
}

/** The photos to show of one place: the best `limit`, the best of them first and the rest as they were taken */
function pickPhotos(photos: Photo[], trip: Trip, userId: UserId | undefined, limit: number, at: (p: Photo) => number): VideoPhoto[] {
  const [best, ...rest] = byLove(photos, userId, at).slice(0, limit);
  if (!best) return [];
  return [best, ...rest.sort((a, b) => at(a) - at(b))].map((p) => {
    const m = trip.members.find((x) => x.id === p.uploaderMemberId);
    const wall = takenWall(p, trip);
    return {
      id: p.id,
      blobKey: p.blobKey,
      thumbKey: p.thumbKey,
      caption: p.caption?.trim() || "",
      by: m ? person(m) : null,
      time: wall ? clockTime(wall) : "",
    };
  });
}
const person = (m: Member) => ({ initial: initialOf(m.name), name: greetName(m.name), color: MEMBER_HEX[m.color] ?? MEMBER_HEX.indigo });

/** Days that can be in a video: at least one stop, or a photo. */
export function videoDays(trip: Pick<Trip, "days">, photos: Pick<Photo, "day">[] = []): number[] {
  return trip.days.map((d, i) => (d.stops.length || photos.some((p) => p.day === i + 1) ? i + 1 : 0)).filter(Boolean);
}

/** A bow between two points, for a way no road is drawn for: a flight seen from above, a boat */
function bow(a: LatLng, b: LatLng): LatLng[] {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180) || 1;
  const x = (b.lng - a.lng) * k;
  const y = b.lat - a.lat;
  // Always bent to the north, as routes on a map are
  const side = x >= 0 ? 1 : -1;
  const c = { lat: (a.lat + b.lat) / 2 + side * x * 0.16, lng: (a.lng + b.lng) / 2 - (side * y * 0.16) / k };
  return Array.from({ length: 23 }, (_, i) => {
    const u = (i + 1) / 24;
    return { lat: (1 - u) ** 2 * a.lat + 2 * u * (1 - u) * c.lat + u * u * b.lat, lng: (1 - u) ** 2 * a.lng + 2 * u * (1 - u) * c.lng + u * u * b.lng };
  });
}

/** One day of the film before its length is decided: `groups` still hold every photo */
interface Draft {
  day: VideoDay;
  /** Photos of one place: after which stop they come (-1: before the first), and whether they are that stop's own */
  groups: { after: number; here: boolean; name: string; number: number; time: string; photos: Photo[] }[];
}

function draftDay(trip: Trip, photos: Photo[], n: number, opts: StoryOptions, at: (p: Photo) => number): Draft {
  const d = trip.days[n - 1];
  const en = !!opts.en;
  const sorted = sortStops(going(d.stops));
  const plan = sortStops(going(opts.plan?.days[n - 1]?.stops ?? d.stops));
  const name = (s: Stop) => shortPlace(stopPlace(s, en));
  const r = dayRoute(sorted);

  // ---------- The way: each leg's km and how it is travelled
  const shape = dayLineWithStops(sorted);
  const line: LatLng[] = [];
  const where = sorted.map(() => -1);
  const legs: (VideoLeg | null)[] = sorted.map(() => null);
  let prev = -1;
  /** The last stop whose pin is right: the day's km run past a wrong one */
  let good = -1;
  sorted.forEach((s, i) => {
    if (!s.coords) return;
    if (prev >= 0) {
      const mode = dayRoute([sorted[prev], s]).legs[0]?.mode ?? "drive";
      const leg = good >= 0 && !r.wrong.includes(s.id) ? dayRoute([sorted[good], s]).legs[0] : null;
      // A leg whose pin looks wrong is not in the day's km, so it isn't counted here either
      legs[i] = { mode, km: leg && !leg.suspect ? leg.km : 0 };
      const from = shape.at[sorted[prev].id];
      const to = shape.at[s.id];
      if ((mode === "flight" || mode === "boat") && to - from === 1) line.push(...bow(sorted[prev].coords!, s.coords));
      line.push(...shape.line.slice(from + 1, to + 1));
    } else line.push(s.coords);
    where[i] = line.length - 1;
    prev = i;
    if (!r.wrong.includes(s.id)) good = i;
  });
  // The counter ends on the day's own total: the plan's typed drives and hops past a stop with no pin are in that one
  const sum = legs.reduce((a, l) => a + (l?.km ?? 0), 0);
  if (sum > 0) for (const l of legs) if (l) l.km = (l.km * r.km) / sum;

  // ---------- The photos: at the stop they are filed under, or at their own place, or at none
  const numbers = new Map<string, number>();
  for (const s of sorted) if (s.coords) numbers.set(s.id, numbers.size + 1);
  const midnight = dayDate(trip, n).getTime();
  const minute = (s: Stop) => midnight + minutesOf(s.time) * 60_000;
  const groups: Draft["groups"] = [];
  const byStop = new Map<string, Photo[]>();
  const loose: Photo[] = [];
  for (const p of photos) if (p.day === n) (p.stopId && plan.some((s) => s.id === p.stopId) ? byStop.get(p.stopId) ?? byStop.set(p.stopId, []).get(p.stopId)! : loose).push(p);
  for (const s of plan) {
    const mine = byStop.get(s.id);
    if (!mine) continue;
    const here = sorted.findIndex((x) => x.id === s.id);
    const place = stopPlace(s, en);
    // On the way somewhere, nobody is at that place yet
    const label = photoPlace(place) || (here >= 0 && !onTheWay(place) ? name(s) : "");
    groups.push({ after: here >= 0 ? here : sorted.filter((x) => minute(x) <= minute(s)).length - 1, here: here >= 0, name: label, number: numbers.get(s.id) ?? 0, time: fmtTime(s.time), photos: mine });
  }
  for (const p of loose.sort((a, b) => at(a) - at(b))) {
    const after = sorted.filter((x) => minute(x) <= at(p)).length - 1;
    const last = groups.find((g) => g.after === after && !g.name && !g.number);
    if (last) last.photos.push(p);
    else groups.push({ after, here: false, name: "", number: 0, time: "", photos: [p] });
  }

  const ends = [sorted.find((s) => s.coords) ?? sorted[0], [...sorted].reverse().find((s) => s.coords) ?? sorted.at(-1)].flatMap((s) => (s ? [name(s)] : []));
  const typed = dayTitle(d, en).trim();
  const date = fmtWeekdayMonthDay(dayDate(trip, n));
  return {
    day: {
      n,
      date,
      title: typed && !AUTO_TITLE.test(typed) ? typed : ends[0] === ends[1] ? (ends[0] ?? date) : `${ends[0]} → ${ends[1]}`,
      stops: sorted.map((s) => ({ id: s.id, name: name(s), time: s.time, coords: s.coords ?? null })),
      photos: [],
      line,
      at: where,
      legs,
      km: r.km,
      estimated: r.estimated,
    },
    groups,
  };
}

/** How much of the trip the film stops for: photos of one place, places with photos in a day, stops arrived at in a day */
type Detail = [perStop: number, places: number, halts: number];
const DETAIL: Detail[] = [
  [3, 99, 99],
  [2, 99, 99],
  [1, 99, 99],
  [1, 6, 6],
  [1, 4, 5],
  [1, 3, 4],
  [1, 2, 3],
  [1, 1, 3],
  [1, 1, 2],
];
/** Legs and photos can run this much faster and still be read */
const TIGHT = 0.72;

function lay(drafts: Draft[], [perStop, places, most]: Detail, trip: Trip, opts: StoryOptions, at: (p: Photo) => number): { days: VideoDay[]; segments: Segment[]; duration: number; stops: number } {
  const segments: Segment[] = [];
  let stops = 0;
  let t = 0;
  const push = (s: Segment) => {
    segments.push(s);
    t = s.t1;
  };
  push({ kind: "title", t0: 0, t1: T.title });
  const days = drafts.map(({ day, groups }) => {
    const love = (g: Draft["groups"][number]) => Math.max(...g.photos.map((p) => p.favBy?.length ?? 0));
    const chosen = [...groups].sort((a, b) => love(b) - love(a) || b.photos.length - a.photos.length || a.after - b.after).slice(0, places);
    const shown = groups.filter((g) => chosen.includes(g));
    // The stops the film arrives at: where the day begins and ends, where its photos are, then the ends of its longest legs. It passes the others.
    const pinned = day.stops.flatMap((s, i) => (s.coords ? [i] : []));
    stops += pinned.length + shown.filter((g) => g.here && !day.stops[g.after].coords).length;
    const halts = new Set([pinned[0], pinned[pinned.length - 1], ...shown.map((g) => pinned.filter((i) => i <= g.after).at(-1))].filter((i) => i !== undefined));
    for (const i of [...pinned].sort((a, b) => (day.legs[b]?.km ?? 0) - (day.legs[a]?.km ?? 0))) if (halts.size < most) halts.add(i);

    if (drafts.length > 1) push({ kind: "day", t0: t, t1: t + T.day, day: day.n });
    const photos: VideoPhotos[] = [];
    const show = (after: number) => {
      for (const g of shown.filter((x) => x.after === after)) {
        const pics = pickPhotos(g.photos, trip, opts.userId, perStop, at);
        push({ kind: "photos", t0: t, t1: t + T.photoIn + pics.length * T.photo, day: day.n, group: photos.length });
        photos.push({ name: g.name, number: g.number, time: g.time, photos: pics });
      }
    };
    show(-1);
    let prev = -1;
    let km = 0;
    day.stops.forEach((s, i) => {
      km += day.legs[i]?.km ?? 0;
      if (s.coords && halts.has(i)) {
        if (prev < 0) push({ kind: "arrive", t0: t, t1: t + T.start, day: day.n, stop: i });
        else {
          const past = pinned.filter((x) => x > prev && x < i).length;
          push({ kind: "drive", t0: t, t1: t + Math.min(4.8, driveSeconds(km) + past * 0.35), day: day.n, from: prev, to: i, km });
          push({ kind: "arrive", t0: t, t1: t + T.arrive, day: day.n, stop: i });
        }
        prev = i;
        km = 0;
      }
      show(i);
    });
    return { ...day, photos };
  });
  push({ kind: "end", t0: t, t1: t + T.end });
  return { days, segments, duration: t, stops };
}

/** Every part shorter, by `k` */
function speed(segments: Segment[], k: (s: Segment) => number): number {
  let c = 0;
  for (const s of segments) {
    const len = (s.t1 - s.t0) * k(s);
    s.t0 = c;
    c = s.t1 = c + len;
  }
  return c;
}

export function buildStory(trip: Trip, photos: Photo[], opts: StoryOptions): Story {
  const perStop = opts.photos ? (opts.perStop ?? 3) : 0;
  const pics = perStop ? photos : [];
  const times = new Map<string, number>();
  const whole = opts.plan ? { ...trip, days: opts.plan.days } : trip;
  const at = (p: Photo) => times.get(p.id) ?? times.set(p.id, placedAt(p, whole)).get(p.id)!;
  const nums = opts.scope === "trip" ? videoDays(trip, pics) : [opts.scope];
  const drafts = nums.map((n) => draftDay(trip, pics, n, opts, at));

  // A long trip gets a shorter look at each day, not a film nobody watches to the end
  const max = opts.maxSeconds ?? 75;
  const quick = (s: Segment) => s.kind === "drive" || s.kind === "photos";
  let film = lay(drafts, [perStop, 99, 99], trip, opts, at);
  for (const [some, places, halts] of DETAIL) {
    film = lay(drafts, [Math.min(some, perStop), places, halts], trip, opts, at);
    const flexible = film.segments.reduce((a, s) => a + (quick(s) ? s.t1 - s.t0 : 0), 0);
    const k = (max - (film.duration - flexible)) / Math.max(1, flexible);
    if (film.duration <= max) break;
    if (k < TIGHT) continue;
    film.duration = speed(film.segments, (s) => (quick(s) ? k : 1));
    break;
  }
  // A month and more: a moment for each day
  const room = Math.max(max, 7 + drafts.length * 2.6);
  if (film.duration > room) film.duration = speed(film.segments, () => room / film.duration);

  const { days, segments, duration } = film;
  // The ways between one evening's place and the next morning's: in the trip's km, as on the Map
  const mornings = opts.scope === "trip" ? nums.flatMap((n) => morningLeg(trip.days, n - 1)?.leg ?? []) : [];
  const first = nums[0];
  const last = nums[nums.length - 1];
  const routes = nums.map((n) => dayRoute(sortStops(going(trip.days[n - 1].stops))));
  const time = routes.map((r) => r.aboutMinutes ?? r.travelMinutes);
  return {
    tripName: trip.name.trim(),
    heading: opts.scope === "trip" ? trip.name.trim() : `Day ${first}`,
    subtitle: opts.scope === "trip" ? fmtSpan(toISODate(dayDate(trip, first)), toISODate(dayDate(trip, last))) : days[0].title === days[0].date ? "" : days[0].title,
    scope: opts.scope,
    days,
    members: trip.members.map(person),
    totals: {
      km: [...days, ...mornings].reduce((a, d) => a + d.km, 0),
      estimated: [...days, ...mornings].some((d) => d.estimated && d.km > 0),
      minutes: routes.some((r, i) => r.km >= 1 && !time[i]) ? 0 : time.reduce((a, m) => a + m, 0),
      stops: film.stops,
      planned: drafts.reduce((a, d) => a + d.day.stops.length, 0),
      photos: days.reduce((a, d) => a + d.photos.reduce((b, g) => b + g.photos.length, 0), 0),
      days: last - first + 1,
    },
    segments,
    duration: Math.round(duration * 100) / 100,
  };
}

import { dayDate, fmtMonthDay, fmtTime, sortStops } from "../dates";
import { dayRoute } from "../geo";
import { initialOf } from "../names";
import { dayLineWithStops, roadFor } from "../roads";
import type { LatLng, Member, MemberColor, Photo, Trip, UserId } from "../types";

/**
 * A trip video's storyboard, worked out from the trip alone (no drawing here):
 * which days, stops, drives and photos appear, and when. draw.ts paints a frame
 * for any time t; encode.ts turns frames into an MP4.
 */

export const MEMBER_HEX: Record<MemberColor, string> = {
  indigo: "#4F46E5",
  violet: "#7C3AED",
  sky: "#0284C7",
  rose: "#E11D48",
  amber: "#D97706",
  emerald: "#059669",
  pink: "#DB2777",
  teal: "#0D9488",
};

export interface VideoPhoto {
  id: string;
  blobKey: string;
  caption: string;
  by: { initial: string; name: string; color: string };
  /** "10:42 AM", or "" */
  time: string;
}

export interface VideoStop {
  id: string;
  name: string;
  /** "HH:mm" */
  time: string;
  coords: LatLng | null;
  photos: VideoPhoto[];
}

export interface VideoDay {
  n: number;
  /** "Dec 2" */
  date: string;
  title: string;
  stops: VideoStop[];
  /** The whole day's drive (road shapes where fetched) */
  line: LatLng[];
  /** Index into `line` of each stop (same order as stops); -1 when it has no pin */
  at: number[];
  /** Cumulative km along `line` at each stop with coords (index = stop index), for the km counter */
  km: number;
  minutes: number;
  /** Every leg that has a road shape */
  roads: boolean;
}

export type Segment =
  | { kind: "title"; t0: number; t1: number }
  | { kind: "day"; t0: number; t1: number; day: number }
  | { kind: "drive"; t0: number; t1: number; day: number; from: number; to: number; km: number }
  | { kind: "arrive"; t0: number; t1: number; day: number; stop: number }
  | { kind: "photos"; t0: number; t1: number; day: number; stop: number }
  | { kind: "end"; t0: number; t1: number };

export interface Story {
  tripName: string;
  /** "Day 1 • Hyderabad → Srisailam" or "Dec 2 – Dec 10 • 9 days" */
  heading: string;
  subtitle: string;
  scope: "trip" | number;
  days: VideoDay[];
  members: { initial: string; color: string; name: string }[];
  totals: { km: number; minutes: number; stops: number; photos: number; days: number };
  segments: Segment[];
  duration: number;
}

export interface StoryOptions {
  scope: "trip" | number;
  photos: boolean;
  /** Most photos per stop (favourites first) */
  perStop?: number;
  /** Aim for at most this many seconds */
  maxSeconds?: number;
  /** Whose favourites count first */
  userId?: UserId;
}

const T = { title: 2.8, day: 1.7, start: 1.3, arrive: 1.0, photo: 1.9, end: 3.6 };

/** "Srisailam — Mallikarjuna Jyotirlinga Darshan" → "Srisailam" for pins and headings */
export function shortPlace(place: string): string {
  const p = place.replace(/^(departure|depart|arrival|arrive|reach|check-?in)\b[:\s—–-]*/i, "").replace(/^(at|in)\s+/i, "");
  const head = p.split(/\s[—–-]\s|,|\(/)[0].trim();
  return (head.length > 26 ? head.slice(0, 25) + "…" : head) || place;
}

/** Seconds for a drive: longer drives get more time, within limits. */
export function driveSeconds(km: number): number {
  return Math.max(1.6, Math.min(4.2, 1.3 + km / 60));
}

function pickPhotos(photos: Photo[], members: Member[], userId: UserId | undefined, limit: number): VideoPhoto[] {
  const fav = (p: Photo) => (p.favBy?.length ? 1 : 0) + (userId && p.favBy?.includes(userId) ? 1 : 0);
  return [...photos]
    .sort((a, b) => fav(b) - fav(a) || (a.takenAt ?? a.uploadedAt) - (b.takenAt ?? b.uploadedAt))
    .slice(0, limit)
    .sort((a, b) => (a.takenAt ?? a.uploadedAt) - (b.takenAt ?? b.uploadedAt))
    .map((p) => {
      const m = members.find((x) => x.id === p.uploaderMemberId);
      return {
        id: p.id,
        blobKey: p.blobKey,
        caption: p.caption?.trim() || "",
        by: { initial: (m?.name ?? "?").charAt(0).toUpperCase(), name: m?.name ?? "Someone", color: MEMBER_HEX[m?.color ?? "indigo"] },
        time: p.takenAt ? fmtTime(`${String(new Date(p.takenAt).getHours()).padStart(2, "0")}:${String(new Date(p.takenAt).getMinutes()).padStart(2, "0")}`) : "",
      };
    });
}

/** Days that can be in a video: at least one stop. */
export function videoDays(trip: Pick<Trip, "days">): number[] {
  return trip.days.map((d, i) => (d.stops.length ? i + 1 : 0)).filter(Boolean);
}

export function buildStory(trip: Trip, photos: Photo[], opts: StoryOptions): Story {
  const perStop = opts.photos ? (opts.perStop ?? 3) : 0;
  const nums = opts.scope === "trip" ? videoDays(trip) : [opts.scope];
  const days: VideoDay[] = nums.map((n) => {
    const d = trip.days[n - 1];
    const sorted = sortStops(d.stops);
    const dayPhotos = photos.filter((p) => p.day === n);
    const stops: VideoStop[] = sorted.map((s, i) => {
      // photos of the day with no stop go with the day's last stop
      const mine = dayPhotos.filter((p) => p.stopId === s.id || (i === sorted.length - 1 && (!p.stopId || !sorted.some((x) => x.id === p.stopId))));
      return { id: s.id, name: shortPlace(s.place), time: s.time, coords: s.coords ?? null, photos: perStop ? pickPhotos(mine, trip.members, opts.userId, perStop) : [] };
    });
    const r = dayRoute(sorted);
    const pinned = sorted.filter((s) => s.coords);
    const shape = dayLineWithStops(sorted);
    return {
      n,
      date: fmtMonthDay(dayDate(trip, n)),
      title: d.title || (pinned.length > 1 ? `${shortPlace(pinned[0].place)} → ${shortPlace(pinned[pinned.length - 1].place)}` : `Day ${n}`),
      stops,
      line: shape.line,
      at: sorted.map((s) => shape.at[s.id] ?? -1),
      km: r.km,
      minutes: r.minutes,
      roads: pinned.every((s, i) => i === pinned.length - 1 || !!roadFor(s, pinned[i + 1])),
    };
  });

  const segments: Segment[] = [];
  let t = 0;
  const push = (s: Segment) => {
    segments.push(s);
    t = s.t1;
  };
  push({ kind: "title", t0: 0, t1: T.title });
  for (const d of days) {
    if (days.length > 1) push({ kind: "day", t0: t, t1: t + T.day, day: d.n });
    let prev = -1;
    d.stops.forEach((s, i) => {
      if (s.coords) {
        if (prev < 0) push({ kind: "arrive", t0: t, t1: t + T.start, day: d.n, stop: i });
        else {
          const a = d.stops[prev];
          const sa = trip.days[d.n - 1].stops.find((x) => x.id === a.id)!;
          const sb = trip.days[d.n - 1].stops.find((x) => x.id === s.id)!;
          const leg = dayRoute([sa, sb]).legs[0];
          const km = leg?.km ?? 0;
          push({ kind: "drive", t0: t, t1: t + driveSeconds(km), day: d.n, from: prev, to: i, km });
          push({ kind: "arrive", t0: t, t1: t + T.arrive, day: d.n, stop: i });
        }
        prev = i;
      }
      if (s.photos.length) push({ kind: "photos", t0: t, t1: t + 0.5 + s.photos.length * T.photo, day: d.n, stop: i });
    });
  }
  push({ kind: "end", t0: t, t1: t + T.end });

  // Long trips: squeeze drives and photos so the video stays share-sized
  const max = opts.maxSeconds ?? 75;
  if (t > max && segments.length > 2) {
    const flexible = segments.filter((s) => s.kind === "drive" || s.kind === "photos").reduce((a, s) => a + (s.t1 - s.t0), 0);
    const fixed = t - flexible;
    const k = Math.max(0.35, (max - fixed) / Math.max(1, flexible));
    let c = 0;
    for (const s of segments) {
      const len = (s.t1 - s.t0) * (s.kind === "drive" || s.kind === "photos" ? k : 1);
      s.t0 = c;
      s.t1 = c + len;
      c = s.t1;
    }
    t = c;
  }

  const allStops = days.flatMap((d) => d.stops);
  const first = days[0];
  const lastDay = days[days.length - 1];
  const totalKm = days.reduce((a, d) => a + d.km, 0);
  return {
    tripName: trip.name,
    heading: opts.scope === "trip" ? trip.name : `Day ${first.n}`,
    subtitle: opts.scope === "trip" ? `${first.date} – ${lastDay.date} • ${days.length} day${days.length === 1 ? "" : "s"}` : first.title,
    scope: opts.scope,
    days,
    members: trip.members.map((m) => ({ initial: initialOf(m.name), color: MEMBER_HEX[m.color] ?? "#4F46E5", name: m.name })),
    totals: { km: totalKm, minutes: days.reduce((a, d) => a + d.minutes, 0), stops: allStops.length, photos: photos.filter((p) => p.day !== null && nums.includes(p.day)).length, days: days.length },
    segments,
    duration: Math.round(t * 100) / 100,
  };
}

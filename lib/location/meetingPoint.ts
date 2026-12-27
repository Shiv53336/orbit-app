import { dayDate, fmtTime, minutesOf, todayIndex } from "../dates";
import type { DocFile, LatLng, Trip, UserId } from "../types";
import { getDistanceUnit, type DistanceUnit } from "../units";
import { fmtMeters, howFar } from "./distance";
import type { Fix } from "./types";

/**
 * Where the group meets on a day: a pin, a name, when the bus leaves, and optionally a photo and a note.
 * Set by whoever runs the trip. Kept on the trip (Trip.meetingPoints); trips without any are unchanged.
 */
export interface MeetingPoint {
  id: string;
  /** 1-based trip day it is for */
  day: number;
  /** "Gate 2 parking" */
  name: string;
  coords: LatLng;
  /** "HH:mm" the bus leaves, by the trip's local time */
  leavesAt?: string | null;
  /** "Look for the navy bus with the gold stripe" */
  note?: string;
  /** A photo of the spot, stored like any other trip file */
  photo?: DocFile | null;
  by: UserId;
  at: number;
}

type WithPoints = { meetingPoints?: MeetingPoint[] };

/** A day's meeting points, by leaving time; those without a time last, newest first. */
export function meetingPointsOn(trip: WithPoints, day: number): MeetingPoint[] {
  return (trip.meetingPoints ?? [])
    .filter((p) => p.day === day)
    .sort((a, b) => (a.leavesAt ? minutesOf(a.leavesAt) : 1e9) - (b.leavesAt ? minutesOf(b.leavesAt) : 1e9) || b.at - a.at);
}

/** How long after the leaving time a meeting point still counts as the one to show. */
export const LEFT_GRACE_MIN = 30;

/** The meeting point that matters now: today's next one to leave (or just left), else today's newest without a time. */
export function currentMeetingPoint(trip: WithPoints & Pick<Trip, "startDate">, now: Date): MeetingPoint | null {
  const today = meetingPointsOn(trip, todayIndex(trip, now));
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return today.find((p) => p.leavesAt && minutesOf(p.leavesAt) + LEFT_GRACE_MIN >= nowMin) ?? today.find((p) => !p.leavesAt) ?? null;
}

/** Adds a meeting point, or replaces the one with the same id. */
export function withMeetingPoint(list: MeetingPoint[] | undefined, point: MeetingPoint): MeetingPoint[] {
  return [...(list ?? []).filter((p) => p.id !== point.id), point];
}

export function withoutMeetingPoint(list: MeetingPoint[] | undefined, id: string): MeetingPoint[] {
  return (list ?? []).filter((p) => p.id !== id);
}

/** A meeting point needs a name and a real place; the time, when given, is "HH:mm". */
export function meetingPointProblem(p: Pick<MeetingPoint, "name" | "coords" | "leavesAt">): string | null {
  if (!p.name.trim()) return "Give the meeting point a name";
  const c = p.coords;
  if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lng) || Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180) return "Put the meeting point on the map";
  if (p.leavesAt && !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.leavesAt)) return "Check the time the bus leaves";
  return null;
}

/** When the bus leaves (ms), or null when no time is set. */
export function leavesAtMs(trip: Pick<Trip, "startDate">, point: Pick<MeetingPoint, "day" | "leavesAt">): number | null {
  if (!point.leavesAt) return null;
  const d = dayDate(trip, point.day);
  d.setHours(0, minutesOf(point.leavesAt), 0, 0);
  return d.getTime();
}

/** "24 min", "1 h 5 min", "2 h" */
export function fmtWait(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

export interface Countdown {
  /** "5:30 PM" */
  time: string;
  /** Whole minutes until it leaves; negative once it has */
  minutes: number;
  /** "Bus leaves at 5:30 PM, in 24 min" */
  line: string;
}

/**
 * The countdown sentence. Minutes until leaving are rounded down, so "in 1 min" never shows after the minute
 * has gone. `what` starts the sentence: "Bus", "Jeep", "Boat".
 */
export function countdown(trip: Pick<Trip, "startDate">, point: Pick<MeetingPoint, "day" | "leavesAt">, now: number, what = "Bus"): Countdown | null {
  const at = leavesAtMs(trip, point);
  if (at == null) return null;
  const time = fmtTime(point.leavesAt!);
  const minutes = Math.floor((at - now) / 60_000);
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days > 0) return { time, minutes, line: `${what} leaves at ${time}${days === 1 ? " tomorrow" : `, in ${days} days`}` };
  if (days < 0) return { time, minutes, line: `${what} was due to leave at ${time}${days === -1 ? " yesterday" : `, ${-days} days ago`}` };
  if (minutes > 0) return { time, minutes, line: `${what} leaves at ${time}, in ${fmtWait(minutes)}` };
  if (minutes === 0) return { time, minutes, line: `${what} leaves at ${time}, now` };
  return { time, minutes, line: `${what} was due to leave at ${time}, ${fmtWait(-minutes)} ago` };
}

/** The three figures under a meeting point: when it leaves, how long from now, and my walk. Missing ones are null. */
export interface MeetingFigures {
  leaves: string | null;
  fromNow: string | null;
  /** "9 min" on foot, an estimate; null without a sure reading or when it's too far to walk */
  walk: string | null;
  /** "450 m" */
  distance: string | null;
  /** On foot I would arrive after it leaves */
  late: boolean;
  /** Use a's sentence: "450 m away, about 9 min walk." */
  line: string | null;
}

/** Works from my own reading on my own phone: nothing is sent. */
export function meetingFigures(trip: Pick<Trip, "startDate">, point: Pick<MeetingPoint, "day" | "leavesAt" | "coords">, fix: Fix | null, now: number, unit: DistanceUnit = getDistanceUnit()): MeetingFigures {
  const c = countdown(trip, point, now);
  const far = howFar(fix, point.coords, now, unit);
  const walkMin = far?.here ? 0 : far?.walkMin;
  return {
    leaves: c?.time ?? null,
    fromNow: c && c.minutes >= 0 ? fmtWait(c.minutes) : null,
    walk: far?.walkMin != null ? `${far.walkMin} min` : null,
    distance: far && !far.rough ? fmtMeters(far.meters, unit) : null,
    late: !!c && c.minutes >= 0 && walkMin != null && walkMin > c.minutes,
    line: far?.line ?? null,
  };
}

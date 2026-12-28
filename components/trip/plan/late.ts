import { lateLine, liveDelay, type LateLine } from "@/lib/cutoff";
import { fmtTime, minutesOf } from "@/lib/dates";
import { lastArrival } from "@/lib/dayTimes";
import { dayRoute } from "@/lib/geo";
import { asksEarlier, todayView } from "@/lib/homeTrip";
import { currentMeetingPoint, meetingPointsOn } from "@/lib/location/meetingPoint";
import { stopNote, stopPlace } from "@/lib/planText";
import type { MeetingPoint, Stop, Trip } from "@/lib/types";
import { shortPlace } from "../placeName";

type Legs = ReturnType<typeof dayRoute>["legs"];

/** Where the group is (the last stop whose time has come) and the next one to reach, with the drive between them. */
export function headingTo(stops: Stop[], legs: Legs, nowMin: number): { next: Stop; drive: number | null } | null {
  let at = -1;
  stops.forEach((s, i) => {
    if (s.done || minutesOf(s.time) <= nowMin) at = i;
  });
  const to = stops.findIndex((s, i) => i > at && !s.done);
  if (at < 0 || to < 0) return null;
  let drive: number | null = 0;
  for (let i = at; i < to; i++) {
    const leg = legs[i];
    drive = drive === null || !leg || leg.suspect ? null : drive + leg.minutes;
  }
  return { next: stops[to], drive };
}

export function dayLateLine(stops: Stop[], legs: Legs, nowMin: number, en: boolean): LateLine | null {
  const go = headingTo(stops, legs, nowMin);
  return go ? lateLine(go.next, shortPlace(stopPlace(go.next, en)), go.drive, nowMin) : null;
}

/** How late the group is now: behind the plan at the next stop, or behind once the drive is counted. Rounded up to 5 min. */
export function lateBy(stops: Stop[], nowMin: number, en: boolean): number {
  const legs = dayRoute(stops).legs;
  const go = headingTo(stops, legs, nowMin);
  const late = go ? (dayLateLine(stops, legs, nowMin, en)?.late ?? 0) : liveDelay(stops, nowMin);
  return Math.ceil(late / 5) * 5;
}

/** What the group has to be on time for next, today */
export type Leave =
  /** It meets somewhere before the next stop */
  | { kind: "meet"; point: MeetingPoint; next: Stop | null }
  /** There is no time left: go now */
  | { kind: "late"; next: Stop; line: LateLine }
  /** The organiser has said when: in the stop's own words, or by where the group meets (or met) for it */
  | { kind: "words"; next: Stop; note: string; meets: MeetingPoint | null; left: MeetingPoint | null }
  /** Worked out from the clock and the way there */
  | { kind: "by"; next: Stop; line: LateLine };

/**
 * One answer for every place that says when to leave: Home's card in Notifications and the Plan's "Running late?".
 * A time worked out from the drive comes last. Where the group meets, and a stop whose own words ask for an earlier
 * time ("Reach the station by 10:45 AM"), are the organiser's, and "Leave by 11:10 AM" would send people off too late.
 */
export function leaveFor(trip: Trip, now: Date, en: boolean): Leave | null {
  const today = todayView(trip, now);
  if (!today) return null;
  const { stops } = today;
  const nowMin = today.at.nowMin;
  const legs = dayRoute(stops).legs;
  const go = headingTo(stops, legs, nowMin);
  const next = go?.next ?? null;

  const meet = currentMeetingPoint(trip, now);
  if (meet?.leavesAt && (!next || minutesOf(meet.leavesAt) < minutesOf(next.time))) return { kind: "meet", point: meet, next };
  if (!go || !next) return null;
  const line = dayLateLine(stops, legs, nowMin, en);
  if (!line) return null;
  if (line.tone === "late") return { kind: "late", next, line };

  const at = minutesOf(next.time);
  const due = lastArrival(next);
  const points = meetingPointsOn(trip, today.day).filter((p) => p.leavesAt);
  const between = (from: number, to: number) => points.find((p) => minutesOf(p.leavesAt!) >= from && minutesOf(p.leavesAt!) <= to) ?? null;
  // The group meets no later than the last moment to leave ("Leave by 9:55 AM" with a bus at 9:40)
  const meets = between(at, due - (go.drive ?? 0));
  // or it has already left from where it met. headingTo's next stop is always the one right after where the group is.
  const left = between(minutesOf(stops[stops.indexOf(next) - 1].time), at - 1);
  if (meets || left || asksEarlier(next, due)) return { kind: "words", next, note: stopNote(next, en), meets, left };
  return { kind: "by", next, line };
}

/** The same in one sentence, for the foot of "Running late?"; null when the group is late already, which the sheet says itself. */
export function leaveSentence(trip: Trip, now: Date, en: boolean): string | null {
  const l = leaveFor(trip, now, en);
  if (!l || l.kind === "late") return null;
  const bus = (p: MeetingPoint) => `The group ${minutesOf(p.leavesAt!) < (todayView(trip, now)?.at.nowMin ?? 0) ? "left" : "leaves"} ${p.name} at ${fmtTime(p.leavesAt!)}.`;
  if (l.kind === "meet") return bus(l.point);
  if (l.kind === "by") return `${l.line.text}.`;
  if (l.meets) return bus(l.meets);
  const place = shortPlace(stopPlace(l.next, en));
  if (l.note) return `${place} at ${fmtTime(l.next.time)}. ${l.note.replace(/[.!?]?$/, (end) => end || ".")}`;
  return l.left ? bus(l.left) : `${place} is booked for ${fmtTime(l.next.time)}.`;
}

import { lateLine, liveDelay, type LateLine } from "@/lib/cutoff";
import { minutesOf } from "@/lib/dates";
import { dayRoute } from "@/lib/geo";
import { stopPlace } from "@/lib/planText";
import type { Stop } from "@/lib/types";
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

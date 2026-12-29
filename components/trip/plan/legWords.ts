import { fmtKm, legTimeKnown, type LegInfo } from "@/lib/geo";
import { fmtClimbTime, fmtHeight } from "@/lib/track";
import { isRoadMode, legWay } from "@/lib/travel";
import type { Stop } from "@/lib/types";
import type { DistanceUnit } from "@/lib/units";

/**
 * The way from one stop to the next, in a few words: "3 km", "Train, 120 km". Only the distance, not a driving
 * time. A walk or a trek also says how long and how much climb, and a time the organiser typed is kept: those are
 * part of the plan. Empty when nothing is known, or when the distance can't be right (its pin has to be checked).
 */
export function legWords(from: Stop, to: Stop, leg: LegInfo | null | undefined, unit: DistanceUnit): string {
  const way = legWay(from, to);
  const known = leg && !leg.suspect ? leg : null;
  const onFoot = way?.mode === "walk";
  const timed = !!known && known.minutes > 0 && known.km >= 1 && (known.timeTyped || (onFoot && (legTimeKnown(known) || known.rule)));
  return [
    way && (!isRoadMode(way.mode) || way.chip) ? way.word : "",
    known ? fmtKm(known.km, known.estimated, unit) : "",
    timed ? `${known.rule ? "about " : ""}${fmtClimbTime(known.minutes)}` : "",
    known && onFoot && known.up ? `${fmtHeight(known.up, unit)} up` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

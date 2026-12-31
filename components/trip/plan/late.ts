import { lateLine, liveDelay, wayTo, type LateLine, type ShiftPlan } from "@/lib/cutoff";
import { fmtDuration, fmtTime, minutesOf } from "@/lib/dates";
import { lastArrival } from "@/lib/dayTimes";
import { settledLeg } from "@/lib/dayNumbers";
import { dayRoute, navigateUrl, type LegInfo } from "@/lib/geo";
import { dueAt, keepsTime } from "@/lib/fixedTime";
import { asksEarlier, oneLine, todayView } from "@/lib/homeTrip";
import { currentMeetingPoint, meetingPointsOn } from "@/lib/location/meetingPoint";
import { stopNote, stopPlace } from "@/lib/planText";
import { isSettingOff } from "@/lib/planWords";
import { isRoadMode } from "@/lib/travel";
import { untilOf } from "@/lib/tripClock";
import type { MeetingPoint, Stop, Trip } from "@/lib/types";
import { shortPlace } from "../placeName";

type Legs = ReturnType<typeof dayRoute>["legs"];

/** Where the group is (the last stop whose time has come) and the next one to reach, with the drive between them. */
export function headingTo(stops: Stop[], legs: Legs, nowMin: number): { next: Stop; drive: number | null } | null {
  const until = untilOf(stops, nowMin);
  let at = -1;
  stops.forEach((s, i) => {
    if (s.done || until(s) <= 0) at = i;
  });
  const to = stops.findIndex((s, i) => i > at && !s.done);
  if (at < 0 || to < 0) return null;
  let drive: number | null = 0;
  for (let i = at; i < to; i++) {
    const leg = legs[i];
    // In the air, on a train or on a boat nobody can hurry, and how long it takes is a guess
    drive = drive === null || !leg || leg.suspect || (i === at && !isRoadMode(leg.mode) && leg.mode !== "walk") ? null : drive + leg.minutes;
  }
  // Setting off is no stop to be at: the group left when its time came, so that much of the way is behind it,
  // and the time the plan gives the way is a better guess than a straight line
  if (drive !== null && until(stops[at]) < 0 && isSettingOff(stops[at])) drive = Math.max(0, Math.min(drive, until(stops[to]) - until(stops[at])) + until(stops[at]));
  return { next: stops[to], drive };
}

export function dayLateLine(stops: Stop[], legs: Legs, nowMin: number, en: boolean): LateLine | null {
  const go = headingTo(stops, legs, nowMin);
  if (!go) return null;
  const place = shortPlace(stopPlace(go.next, en));
  if (keepsTime(go.next)) {
    // A train goes at its time, and its own words may want the group there before that. The way is to the station.
    const drive = wayTo(stops[stops.indexOf(go.next) - 1], go.next);
    const eta = nowMin + (drive ?? 0);
    if (eta > dueAt(go.next)) return { tone: "late", late: Math.max(0, eta - minutesOf(go.next.time)), text: `Leave now: ${place} at ${fmtTime(go.next.time)}` };
    return lateLine(go.next, place, drive, nowMin);
  }
  return lateLine(go.next, place, go.drive, nowMin);
}

/**
 * What both late sheets say about the train ahead: that it may be missed, or, when nobody knows how long the way to
 * the station takes, how much time there is for it. Null when it fits, or when there is none.
 */
export function trainWords({ missed, unsure }: Pick<ShiftPlan, "missed" | "unsure">, nameOf: (s: Stop) => string, skip = "Skip a stop before it."): { bad: boolean; text: string } | null {
  const at = (s: Stop) => `${nameOf(s)} at ${oneLine(fmtTime(s.time))}`;
  if (missed) return { bad: true, text: `You may miss ${at(missed.stop)}. ${missed.before ? skip : "Leave now."}` };
  if (!unsure) return null;
  return { bad: false, text: `${nameOf(unsure.stop)} is at ${oneLine(fmtTime(unsure.stop.time))}. ${unsure.left >= 5 ? `You have about ${oneLine(fmtDuration(unsure.left))} to get there. ` : ""}Leave in good time.` };
}

/**
 * What "Running late" says when nothing is in the way. With no closing time and no train ahead, Orbit has nothing to
 * check the delay against, and says that instead of a promise. `fixed`: a stop was skipped or moved to make it fit.
 */
export function fitWords({ outcome, hold }: Pick<ShiftPlan, "outcome" | "hold">, fixed: boolean): { known: boolean; text: string } {
  const known = fixed || !!hold || outcome.checks.length > 0;
  return { known, text: known ? "Everything still fits." : "No closing times to check." };
}

const BED = /\bcheck[\s-]?in\b|\b(?:hotel|resort|lodge|homestay|hostel|guest ?house|night (?:stay|halt))\b/i;
const NOT_BED = /\b(?:check[\s-]?out|leave|leaving|depart\p{L}*|breakfast|lunch|brunch|tea|coffee)\b/iu;
/** The stop where the group gets to its bed for the night: the day's last check-in or hotel after noon; null when no stop says so. */
export function bedStop(stops: Stop[]): Stop | null {
  const names = (s: Stop) => s.placeEn || s.place;
  return stops.filter((s) => minutesOf(s.time) >= 12 * 60 && BED.test(names(s)) && !NOT_BED.test(names(s))).at(-1) ?? null;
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
  // Nobody knows how long the way to the station takes: what the organiser wrote about the train still counts
  if (!line && !keepsTime(next)) return null;
  if (line?.tone === "late") return { kind: "late", next, line };

  const at = minutesOf(next.time);
  const due = lastArrival(next);
  const points = meetingPointsOn(trip, today.day).filter((p) => p.leavesAt);
  const between = (from: number, to: number) => points.find((p) => minutesOf(p.leavesAt!) >= from && minutesOf(p.leavesAt!) <= to) ?? null;
  // The group meets no later than the last moment to leave ("Leave by 9:55 AM" with a bus at 9:40)
  const meets = between(at, due - (keepsTime(next) ? 0 : (go.drive ?? 0)));
  // or it has already left from where it met. headingTo's next stop is always the one right after where the group is.
  const left = between(minutesOf(stops[stops.indexOf(next) - 1].time), at - 1);
  if (meets || left || asksEarlier(next, due)) return { kind: "words", next, note: stopNote(next, en), meets, left };
  return line && { kind: "by", next, line };
}

/** Where the group goes after the stop whose time has come */
export interface NextUp {
  /** "Pushkar Lake" */
  name: string;
  /** What Navigate leads to: the stop, or where the group meets first */
  to: Pick<Stop, "place" | "coords"> & Partial<Pick<Stop, "placeEn" | "pinQuery">>;
  /** "Next: Pushkar Lake, leave by 11:15 AM" */
  text: string;
  /** The way there from the stop before it; null for a meeting point, and until it is known (lib/dayNumbers.ts settledLeg) */
  leg: LegInfo | null;
}

/**
 * What comes after the stop the group is at, for the ticket on Home and on the Plan: by the very rule of the card in
 * Notifications (leaveFor), so Navigate leads to one place everywhere. Null after the day's last stop.
 */
export function nextUp(trip: Trip, now: Date, en: boolean): NextUp | null {
  const today = todayView(trip, now);
  if (!today) return null;
  const leave = leaveFor(trip, now, en);
  if (leave?.kind === "meet") {
    const { name, coords, leavesAt } = leave.point;
    return { name, to: { place: name, coords }, text: `Next: ${name}, the group leaves at ${oneLine(fmtTime(leavesAt!))}`, leg: null };
  }
  const { stops } = today;
  const legs = dayRoute(stops).legs;
  const next = headingTo(stops, legs, today.at.nowMin)?.next;
  if (!next) return null;
  const name = shortPlace(stopPlace(next, en));
  const when =
    leave?.kind === "late" ? ", leave now" : leave?.kind === "by" ? `, ${oneLine(leave.line.text.split(" for ")[0].replace("Leave", "leave"))}` : ` at ${oneLine(fmtTime(next.time))}`;
  const n = stops.indexOf(next);
  const leg = settledLeg(legs[n - 1], stops[n - 1], next);
  return { name, to: next, text: `Next: ${name}${when}`, leg: leg && !leg.suspect ? leg : null };
}

/**
 * Its line on a ticket. "leave by 11:15 AM" stays in one piece, but in large text (`big`) that piece can be wider than the
 * ticket and broke inside the time: there it may break between its words, and only the time holds together.
 */
export const nextWords = (next: Pick<NextUp, "text">, big: boolean): string => (big ? next.text.replace(/(\D)\u00a0/g, "$1 ") : next.text);

/**
 * Navigate on a live ticket. Before a stop's time it leads there. Once its time has come it leads to what comes next,
 * and is left out when that has no place on the map; after the last stop it still leads there, but is no longer the
 * main thing to do. `main`: it is the gold button.
 */
export function ticketWay(stop: NextUp["to"], here: boolean, over: boolean, next: NextUp | null): { url: string | null; to?: string; main: boolean } {
  const url = navigateUrl(next ? next.to : stop);
  return { url, to: next?.name, main: !!url && !over && (!here || !!next) };
}

/**
 * Whether a live ticket has anything on its stub: Navigate, "Mark done" for whoever may tick, or a paper to show
 * (`paper`). With none of them the ticket ends after its words, with no line to tear and no empty strip.
 */
export function hasStub(way: { url: string | null }, canEdit: boolean, paper = false): boolean {
  return !!way.url || canEdit || paper;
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

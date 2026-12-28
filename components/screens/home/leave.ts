import { closingMin } from "@/lib/dayTimes";
import { fmtTime, minutesOf } from "@/lib/dates";
import { dayRoute, type LegInfo } from "@/lib/geo";
import { asksEarlier, oneLine, todayView } from "@/lib/homeTrip";
import { countdown, currentMeetingPoint, meetingPointsOn } from "@/lib/location/meetingPoint";
import { stopNote, stopPlace } from "@/lib/planText";
import type { LatLng, Stop, Trip } from "@/lib/types";
import { shortPlace } from "../../trip/placeName";
import { dayLateLine, headingTo } from "../../trip/plan/late";

/** How close it has to be to be worth a card of its own */
const WITHIN = 3 * 60;

export interface LeaveCard {
  /** "Leave by 10:55 AM" */
  title: string;
  /** "Kashi Vishwanath Temple at 9:00 AM. Closes at 11:00 AM" */
  sub: string;
  /** The stop it is about, for its picture */
  stop?: Stop;
  /** The way there, when it says something the card doesn't yet */
  leg: LegInfo | null;
  /** Where Navigate goes */
  to: { place: string; coords?: LatLng | null };
}

/**
 * What a live trip has to be on time for next. Where the group meets comes first, when that is before the next stop.
 * Then the way to that stop: the time to leave is the very line the Plan has (plan/late.ts), so both always say the
 * same. A stop whose own words ask for an earlier time gets those words instead of a time to leave.
 */
export function leaveCard(trip: Trip, now: Date, en: boolean): LeaveCard | null {
  const today = todayView(trip, now);
  if (!today) return null;
  const { stops } = today;
  const nowMin = today.at.nowMin;
  const legs = dayRoute(stops).legs;
  const go = headingTo(stops, legs, nowMin);

  const meet = currentMeetingPoint(trip, now);
  const meetAt = meet?.leavesAt ? minutesOf(meet.leavesAt) : null;
  if (meet && meetAt !== null && meetAt - nowMin <= WITHIN && (!go || meetAt < minutesOf(go.next.time))) {
    const line = countdown(trip, meet, now.getTime(), "The group")?.line ?? "";
    // "The group leaves at 8:30 AM, in 10 min"
    const cut = line.lastIndexOf(", ");
    return { title: line.slice(0, cut), sub: `${line.slice(cut + 2).replace(/^./, (c) => c.toUpperCase())}, from ${meet.name}`, stop: go?.next, leg: null, to: { place: meet.name, coords: meet.coords } };
  }

  if (!go) return null;
  const { next } = go;
  const at = minutesOf(next.time);
  if (at - nowMin > WITHIN) return null;
  const line = dayLateLine(stops, legs, nowMin, en);
  if (!line) return null;
  const place = stopPlace(next, en);
  const time = oneLine(fmtTime(next.time));
  const index = stops.indexOf(next);
  // headingTo's next stop is always the one right after where the group is
  const leg = legs[index - 1] ?? null;
  const card = { stop: next, leg, to: next };
  if (line.tone === "late") return { ...card, leg: null, title: "Leave now", sub: capital(oneLineTimes(line.text.replace(/^Leave now: /, ""))) };
  const due = closingMin(next) ?? at;
  const point = (from: number, to: number) => meetingPointsOn(trip, today.day).find((p) => p.leavesAt && minutesOf(p.leavesAt) >= from && minutesOf(p.leavesAt) < to);
  // The group meets before the last moment to leave ("Leave by 10:55 AM" with a bus at 9:40), or it has already left
  // from where it met: when to leave is the organiser's to say then
  const meets = point(at, due - (go.drive ?? 0));
  const left = point(minutesOf(stops[index - 1].time), at);
  if (meets || left || asksEarlier(next, due)) {
    const note = meets ? "" : stopNote(next, en);
    const group = meets ? `The group leaves ${meets.name} at ${oneLine(fmtTime(meets.leavesAt!))}` : left ? `The group left ${left.name} at ${oneLine(fmtTime(left.leavesAt!))}` : "";
    // "The group leaves Hotel lobby at 9:40 AM, 3 km away" would be about the lobby
    return { ...card, leg: !note && group ? null : leg, title: `${shortPlace(place)} at ${time}`, sub: note || group || `Booked for ${time}` };
  }
  return {
    ...card,
    leg: next.closesAt ? null : leg,
    title: line.text.slice(0, line.text.lastIndexOf(" for ")),
    sub: next.closesAt ? `${place}, planned for ${time}. It closes at ${oneLine(fmtTime(next.closesAt))}` : `${place} at ${time}`,
  };
}

const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const oneLineTimes = (s: string) => s.replace(/(\d) (AM|PM)/g, "$1\u00a0$2");

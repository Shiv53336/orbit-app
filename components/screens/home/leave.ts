import { fmtTime, minutesOf } from "@/lib/dates";
import { settledLeg } from "@/lib/dayNumbers";
import { dayRoute, type LegInfo } from "@/lib/geo";
import { oneLine, todayView } from "@/lib/homeTrip";
import { countdown } from "@/lib/location/meetingPoint";
import { stopPlace } from "@/lib/planText";
import type { LatLng, Stop, Trip } from "@/lib/types";
import { shortPlace } from "../../trip/placeName";
import { leaveFor } from "../../trip/plan/late";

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
 * What a live trip has to be on time for next. What it is and when is plan/late.ts leaveFor, the very rule behind the
 * Plan's "Running late?", so both always say the same; here it only gets a card.
 */
export function leaveCard(trip: Trip, now: Date, en: boolean): LeaveCard | null {
  const today = todayView(trip, now);
  const leave = leaveFor(trip, now, en);
  if (!today || !leave) return null;
  if (minutesOf(leave.kind === "meet" ? leave.point.leavesAt! : leave.next.time) - today.at.nowMin > WITHIN) return null;

  if (leave.kind === "meet") {
    const line = countdown(trip, leave.point, now.getTime(), "The group")?.line ?? "";
    // "The group leaves at 8:30 AM, in 10 min"
    const cut = line.lastIndexOf(", ");
    return { title: line.slice(0, cut), sub: `${capital(line.slice(cut + 2))}, from ${leave.point.name}`, stop: leave.next ?? undefined, leg: null, to: { place: leave.point.name, coords: leave.point.coords } };
  }

  const { next } = leave;
  const { stops } = today;
  const place = stopPlace(next, en);
  const time = oneLine(fmtTime(next.time));
  // The next stop is always the one right after where the group is
  const n = stops.indexOf(next);
  const leg = n > 0 ? settledLeg(dayRoute(stops).legs[n - 1], stops[n - 1], next) : null;
  const card = { stop: next, leg, to: next };
  if (leave.kind === "late") return { ...card, leg: null, title: "Leave now", sub: capital(oneLineTimes(leave.line.text.replace(/^Leave now: /, ""))) };
  if (leave.kind === "words") {
    const { meets, left } = leave;
    const note = meets ? "" : leave.note;
    const group = meets ? `The group leaves ${meets.name} at ${oneLine(fmtTime(meets.leavesAt!))}` : left ? `The group left ${left.name} at ${oneLine(fmtTime(left.leavesAt!))}` : "";
    // "The group leaves Hotel lobby at 9:40 AM, 3 km away" would be about the lobby
    return { ...card, leg: !note && group ? null : leg, title: `${shortPlace(place)} at ${time}`, sub: note || group || `Booked for ${time}` };
  }
  return {
    ...card,
    leg: next.closesAt ? null : leg,
    title: leave.line.text.slice(0, leave.line.text.lastIndexOf(" for ")),
    sub: next.closesAt ? `${place}, planned for ${time}. It closes at ${oneLine(fmtTime(next.closesAt))}` : `${place} at ${time}`,
  };
}

const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const oneLineTimes = (s: string) => s.replace(/(\d) (AM|PM)/g, "$1\u00a0$2");

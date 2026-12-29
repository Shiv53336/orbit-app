import { canManage } from "../agency";
import { addDays, dayDate, toISODate, tripPhase } from "../dates";
import { readJSON, writeJSON } from "../storage";
import type { Member, Trip, UserId } from "../types";
import type { Audience } from "./types";

/**
 * Saying yes to sharing: per person, per trip, never on by default. What someone agreed to and whether
 * sharing is on are kept on this phone only (the position itself is the only thing that travels).
 */

/** Raise this when the words of the consent screen change in meaning: everyone is asked again. */
export const CONSENT_VERSION = 1;

/** Who reads a traveller's position: the people who run the trip. The security rules say the same (`runs`). */
export function seesPositions(trip: Pick<Trip, "ownerId" | "agency">, uid: UserId): boolean {
  return trip.ownerId === uid || canManage(trip, uid);
}

/** Those people, by their record on the trip, for naming them on the consent screen. */
export function viewers(trip: Pick<Trip, "ownerId" | "agency" | "members">): Member[] {
  return trip.members.filter((m) => !!m.userId && seesPositions(trip, m.userId));
}

/** "Asha", "Asha and Ravi", "Asha, Ravi and Meera"; the agency by its name. */
export function viewerNames(trip: Pick<Trip, "ownerId" | "agency" | "members">): string {
  const names = viewers(trip).map((m) => (trip.agency && m.userId === trip.agency.ownerId ? trip.agency.name : m.name.split(/\s+/)[0]));
  const list = [...new Set(names.filter(Boolean))];
  if (!list.length) return trip.agency?.name ?? "the organiser";
  return list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** The one day sharing can be on for: today, while the trip is running. */
export interface ShareWindow {
  /** 1-based trip day */
  day: number;
  /** "YYYY-MM-DD" */
  date: string;
  /** Midnight at the end of that day (ms): sharing stops here at the latest */
  until: number;
}

/** null before Day 1 and after the last day: there is nothing to share outside the trip. */
export function shareWindow(trip: Pick<Trip, "startDate" | "days">, now: Date): ShareWindow | null {
  const p = tripPhase(trip, now);
  if (p.phase !== "live") return null;
  const date = dayDate(trip, p.day);
  return { day: p.day, date: toISODate(date), until: addDays(date, 1).getTime() };
}

export interface ConsentPoint {
  icon: "pin" | "users" | "clock" | "trash";
  title: string;
  text: string;
}

export interface ConsentText {
  title: string;
  lead: string;
  points: ConsentPoint[];
  /** Said under the points: what happens when the button is pressed */
  next: string;
  yes: string;
  no: string;
}

/**
 * The screen shown BEFORE the phone's own permission question. The words live here so the screen,
 * the tests and docs/LOCATION.md say one thing; each sentence is something the code does.
 */
export function consentText(audience: Audience, trip: Pick<Trip, "ownerId" | "agency" | "members">): ConsentText {
  if (audience === "group") {
    return {
      title: "Show the group where you are?",
      lead: "Travellers walking to the meeting point can see how far away you are.",
      points: [
        { icon: "pin", title: "What is shared", text: "Your position while Orbit is open on your screen. Nothing is sent when Orbit is closed or your screen is off." },
        { icon: "users", title: "Who sees it", text: "Everyone on this trip, and nobody else." },
        { icon: "clock", title: "When it stops", text: "When you turn it off, at midnight, and when the trip ends. You turn it on again yourself each day." },
        { icon: "trash", title: "What is kept", text: "Only your latest position and its time. No record of where you have been. It is deleted when you stop." },
      ],
      next: "Your phone will ask for permission next. You can turn this off at any time with one tap.",
      yes: "Show my position",
      no: "Not now",
    };
  }
  const who = viewerNames(trip);
  // Friends have no tour leader: whoever runs the trip is named (MAP-86)
  const tour = !!trip.agency;
  return {
    title: tour ? "Share your location with your tour leader?" : `Share your location with ${who}?`,
    lead: `It helps ${tour ? "the leader" : who} see who is at the meeting point and who is still on the way.`,
    points: [
      { icon: "pin", title: "What is shared", text: "Your position while Orbit is open on your screen. Nothing is sent when Orbit is closed or your screen is off." },
      { icon: "users", title: "Who sees it", text: `Only ${who}, who ${viewers(trip).length > 1 ? "run" : "runs"} this trip. Other travellers never see it.` },
      { icon: "clock", title: "When it stops", text: `When you turn it off, ${tour ? "when your leader ends the day's tour" : `when ${who} ${viewers(trip).length > 1 ? "end" : "ends"} it for the day`}, at midnight at the latest, and for good when the trip ends. You turn it on again yourself each day.` },
      { icon: "trash", title: "What is kept", text: "Only your latest position and its time. No record of where you have been. It is deleted when sharing stops." },
    ],
    next: "Your phone will ask for permission next. You can turn sharing off at any time with one tap.",
    yes: "Share my location",
    no: "Not now",
  };
}

/* ---------- what this phone remembers ---------- */

interface Saved {
  agreed?: { v: number; at: number };
  /** Sharing is on for this day, until this time */
  on?: { date: string; until: number; kind?: "leader" | "bus" };
}
type SavedAll = Record<string, Partial<Record<Audience, Saved>>>;

const key = (uid: UserId) => `orbit.v1.location.${uid}`;

function read(uid: UserId, tripId: string, audience: Audience): Saved {
  return readJSON<SavedAll>(key(uid), {})[tripId]?.[audience] ?? {};
}

function write(uid: UserId, tripId: string, audience: Audience, value: Saved) {
  const all = readJSON<SavedAll>(key(uid), {});
  writeJSON(key(uid), { ...all, [tripId]: { ...all[tripId], [audience]: value } });
}

/** Whether this person has said yes on this trip, to the words as they are now. */
export function hasAgreed(uid: UserId, tripId: string, audience: Audience): boolean {
  return read(uid, tripId, audience).agreed?.v === CONSENT_VERSION;
}

export function agree(uid: UserId, tripId: string, audience: Audience, at: number): void {
  write(uid, tripId, audience, { ...read(uid, tripId, audience), agreed: { v: CONSENT_VERSION, at } });
}

/** Takes the yes back: the screen is shown again before sharing can start. */
export function withdraw(uid: UserId, tripId: string, audience: Audience): void {
  write(uid, tripId, audience, {});
}

/** Sharing that was on and is still inside its day, or null. */
export function savedOn(uid: UserId, tripId: string, audience: Audience, now: number): NonNullable<Saved["on"]> | null {
  const s = read(uid, tripId, audience);
  return hasAgreed(uid, tripId, audience) && s.on && now < s.on.until ? s.on : null;
}

/** Sharing that was left on and whose day has passed: its stored position still has to be taken away. */
export function savedExpired(uid: UserId, tripId: string, audience: Audience, now: number): boolean {
  const on = read(uid, tripId, audience).on;
  return !!on && now >= on.until;
}

export function markOn(uid: UserId, tripId: string, audience: Audience, on: NonNullable<Saved["on"]>): void {
  write(uid, tripId, audience, { ...read(uid, tripId, audience), on });
}

export function markOff(uid: UserId, tripId: string, audience: Audience): void {
  const { on: _on, ...rest } = read(uid, tripId, audience);
  write(uid, tripId, audience, rest);
}

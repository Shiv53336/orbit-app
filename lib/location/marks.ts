import { guests } from "../agency";
import { initials, type MapMark } from "../mapExtras";
import type { MeetingPoint, Member, Trip } from "../types";
import type { DistanceUnit } from "../units";
import { seesPositions } from "./consent";
import { fmtAge, fmtMeters } from "./distance";
import { isRough } from "./fixes";
import type { BeaconView, RollRow, RollSummary } from "./rollcall";

/**
 * Shared positions as marks on a map. Two rules, tested: every mark says how old it is, and one that is
 * not current is drawn as "old", never in the colour of someone who is there now.
 */

/** Who the leader's map looks for: the travellers. The people who run the trip can't share with themselves. */
export function lookedFor(trip: Pick<Trip, "members" | "agency" | "ownerId">): Member[] {
  return guests(trip).filter((m) => !m.userId || !seesPositions(trip, m.userId));
}

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

function personMark(r: RollRow): MapMark {
  const dot = r.dot!;
  const age = fmtAge(r.ageMs ?? 0);
  const rough = isRough(dot) || r.status === "unsure";
  return {
    id: `who-${r.memberId}`,
    kind: "person",
    coords: { lat: dot.lat, lng: dot.lng },
    text: initials(r.name),
    name: `${first(r.name)} · ${age}`,
    label: `${r.name}: ${r.line}`,
    tone: !dot.current ? "old" : r.status === "far" ? "far" : "way",
    ...(rough ? { area: dot.accuracy, rough: true } : {}),
  };
}

/**
 * The meeting point and everyone who shares. Those who are there are one bubble with their number, so forty
 * dots don't lie on top of each other; its age is the oldest among them. The rest are drawn one by one.
 */
export function rollMarks(roll: RollSummary, target: Pick<MeetingPoint, "name" | "coords">): MapMark[] {
  const here = roll.rows.filter((r) => r.status === "here");
  const oldest = Math.max(0, ...here.map((r) => r.ageMs ?? 0));
  const spot: MapMark = here.length
    ? { id: "here", kind: "person", tone: "here", coords: target.coords, text: String(here.length), name: `${target.name} · ${fmtAge(oldest)}`, label: `${here.length} at ${target.name}, seen ${fmtAge(oldest)} or sooner` }
    : { id: "here", kind: "meeting", coords: target.coords, name: target.name, label: `Meeting point: ${target.name}` };
  return [...roll.rows.filter((r) => r.dot && r.status !== "here").map(personMark), spot];
}

/** The leader or the bus on a traveller's map. */
export function beaconMark(b: BeaconView, leaderName: string | undefined, unit?: DistanceUnit): MapMark {
  const rough = isRough(b);
  return {
    id: `beacon-${b.uid}`,
    kind: b.kind,
    coords: { lat: b.lat, lng: b.lng },
    text: initials(leaderName ?? "Leader"),
    name: `${b.kind === "bus" ? "Bus" : (first(leaderName ?? "") || "Leader")} · ${fmtAge(b.ageMs)}`,
    label: `${b.line}, within ${fmtMeters(b.accuracy, unit)}`,
    ...(b.current ? {} : { tone: "old" as const }),
    ...(rough ? { area: b.accuracy, rough: true } : {}),
  };
}

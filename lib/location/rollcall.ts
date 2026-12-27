import type { LatLng, Member } from "../types";
import { getDistanceUnit, type DistanceUnit } from "../units";
import { fmtAge, fmtMeters, HERE_ACCURACY_M, HERE_M, MAX_WALK_MIN, walkMinutes } from "./distance";
import { distanceM, ROUGH_M } from "./fixes";
import type { SharedPosition } from "./types";

/**
 * Use b: from the positions travellers chose to share, who is at the meeting point. And use c: where the
 * leader or the bus is, for a traveller. Pure: positions in, words and dots out.
 *
 * Two rules above all. Every position says how old it is. And a position older than FRESH_MS is never
 * drawn or counted as where someone is now: with sharing only while Orbit is open, an old position
 * means the phone went into a pocket, not that the person stood still.
 */

/** Farther than this from the meeting point (metres) is "far". */
export const FAR_M = 1_000;
/** A position this recent counts as now. A phone that is sharing sends at least once a minute. */
export const FRESH_MS = 3 * 60_000;

/**
 * here: at the meeting point, on a sure reading. coming: on the way. far: over a kilometre off.
 * unsure: the reading is too rough to say which. stale: shared, but not seen lately.
 * off: not sharing, or not on Orbit.
 */
export type RollStatus = "here" | "coming" | "far" | "unsure" | "stale" | "off";

export interface RollRow {
  memberId: string;
  name: string;
  status: RollStatus;
  /** Straight-line metres from the meeting point, when there is a position */
  meters?: number;
  /** An estimate at WALK_KMH; only for people on the way */
  walkMin?: number;
  /** Would not make it on foot before the bus leaves */
  late?: boolean;
  ageMs?: number;
  /** "Seen 4 min ago" */
  seen?: string;
  /** The whole line for a list: "250 m away, about 5 min walk. Seen 1 min ago" */
  line: string;
  /** What to draw. `current` false: draw it faded with its age, never as a live dot. Rough ones are an area. */
  dot?: LatLng & { accuracy: number; current: boolean };
}

export interface RollSummary {
  rows: RollRow[];
  counts: Record<RollStatus, number>;
  total: number;
  /** "39 of 42 are at the meeting point" */
  headline: string;
  /** What the count can and can't tell the leader */
  note: string;
}

/**
 * The leader's clock may be wrong. A position can't have been sent in the future, so the newest
 * server time seen is a floor for "now": a slow clock is corrected, and a fast clock only makes
 * positions look older, which errs on the safe side.
 */
export function nowFor(positions: Pick<SharedPosition, "sentAt">[], localNow: number): number {
  return positions.reduce((now, p) => Math.max(now, p.sentAt), localNow);
}

/** How long ago the position was measured: time since the server took it, plus how old it already was. */
export function ageOf(p: Pick<SharedPosition, "sentAt" | "fixAge">, now: number): number {
  return Math.max(0, now - p.sentAt) + Math.max(0, p.fixAge);
}

/** Where a reading puts someone against a place, allowing for how sure the reading is. */
export function classify(meters: number, accuracy: number): Exclude<RollStatus, "stale" | "off"> {
  if (meters <= HERE_M && accuracy <= HERE_ACCURACY_M) return "here";
  // Even the nearest it could be is far
  if (meters - accuracy > FAR_M) return "far";
  // An area, not a point, or a doubt bigger than the distance itself: can't say
  if (accuracy > ROUGH_M || meters <= accuracy) return "unsure";
  return meters > FAR_M ? "far" : "coming";
}

const ORDER: RollStatus[] = ["far", "coming", "unsure", "stale", "off", "here"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface RollInput {
  /** Who to count: the travellers (lib/agency travellers()) */
  members: Pick<Member, "id" | "name" | "userId">[];
  positions: SharedPosition[];
  /** The meeting point */
  target: LatLng;
  /** "the bus", "Gate 2 parking": follows "at" in the headline. Default "the meeting point" */
  at?: string;
  /** This phone's clock (ms); corrected with nowFor inside */
  now: number;
  /** When the bus leaves (ms), to flag who can't walk it in time */
  leavesAt?: number | null;
  unit?: DistanceUnit;
}

export function rollCall({ members, positions, target, at = "the meeting point", now: localNow, leavesAt, unit = getDistanceUnit() }: RollInput): RollSummary {
  const now = nowFor(positions, localNow);
  const byUid = new Map(positions.filter((p) => p.until > now).map((p) => [p.uid, p]));
  const rows = members.map((m): RollRow => {
    const base = { memberId: m.id, name: m.name };
    const p = m.userId ? byUid.get(m.userId) : undefined;
    if (!p) return { ...base, status: "off", line: m.userId ? "Not sharing location" : "Not on Orbit yet" };
    const ageMs = ageOf(p, now);
    const meters = distanceM(p, target);
    const where = classify(meters, p.accuracy);
    const away = where === "here" ? `at ${at}` : where === "unsure" ? `within about ${fmtMeters(meters + p.accuracy, unit)}` : `${fmtMeters(meters, unit)} away`;
    if (ageMs > FRESH_MS) {
      return { ...base, status: "stale", meters, ageMs, seen: `Last seen ${fmtAge(ageMs)}`, line: `Last seen ${fmtAge(ageMs)}, ${away}`, dot: { lat: p.lat, lng: p.lng, accuracy: p.accuracy, current: false } };
    }
    const seen = `Seen ${fmtAge(ageMs)}`;
    const dot = { lat: p.lat, lng: p.lng, accuracy: p.accuracy, current: true };
    if (where === "here") return { ...base, status: "here", meters, ageMs, seen, line: `${cap(away)}. ${seen}`, dot };
    if (where === "unsure") return { ...base, status: "unsure", meters, ageMs, seen, line: `Somewhere ${away}: their phone gives only a rough position. ${seen}`, dot };
    const walk = walkMinutes(meters);
    const walkMin = walk <= MAX_WALK_MIN ? walk : undefined;
    const late = leavesAt != null && (walkMin == null || now + walkMin * 60_000 > leavesAt) ? true : undefined;
    return { ...base, status: where, meters, walkMin, late, ageMs, seen, line: `${cap(away)}${walkMin ? `, about ${walkMin} min walk` : ""}. ${seen}`, dot };
  });
  rows.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (b.meters ?? 0) - (a.meters ?? 0) || a.name.localeCompare(b.name));
  const counts: Record<RollStatus, number> = { here: 0, coming: 0, far: 0, unsure: 0, stale: 0, off: 0 };
  for (const r of rows) counts[r.status]++;
  const total = rows.length;
  const unknown = counts.stale + counts.off + counts.unsure;
  return {
    rows,
    counts,
    total,
    headline: `${counts.here} of ${total} ${counts.here === 1 ? "is" : "are"} at ${at}`,
    note: unknown
      ? `${unknown} can't be placed: ${unknown === 1 ? "their phone isn't" : "their phones aren't"} sharing right now. Positions come only from phones with Orbit open, so count heads before you leave.`
      : "Positions come from phones with Orbit open. Count heads before you leave.",
  };
}

/** Use c: the leader's or the bus's position, as a traveller sees it. */
export interface BeaconView extends LatLng {
  uid: string;
  kind: "leader" | "bus";
  accuracy: number;
  /** false: seen a while ago, drawn faded with its age, never as where the bus is now */
  current: boolean;
  ageMs: number;
  /** "The bus, seen just now" / "The bus was here 6 min ago" */
  line: string;
}

/** Positions older than this are not shown at all. */
export const BEACON_GONE_MS = 20 * 60_000;

/** The newest leader or bus position (the bus first, when both are fresh), or null when there is nothing recent enough to show. */
export function beaconView(beacons: SharedPosition[], localNow: number, leaderName?: string): BeaconView | null {
  const now = nowFor(beacons, localNow);
  const live = beacons.filter((p) => p.until > now && ageOf(p, now) <= BEACON_GONE_MS);
  if (!live.length) return null;
  const fresh = live.filter((p) => ageOf(p, now) <= FRESH_MS);
  const pool = fresh.length ? fresh : live;
  const p = pool.find((x) => x.kind === "bus") ?? [...pool].sort((a, b) => ageOf(a, now) - ageOf(b, now))[0];
  const ageMs = ageOf(p, now);
  const kind = p.kind === "bus" ? "bus" : "leader";
  const who = kind === "bus" ? "The bus" : (leaderName ?? "Your leader");
  const current = ageMs <= FRESH_MS;
  return { uid: p.uid, kind, lat: p.lat, lng: p.lng, accuracy: p.accuracy, current, ageMs, line: current ? `${who}, seen ${fmtAge(ageMs)}` : `${who} was here ${fmtAge(ageMs)}` };
}

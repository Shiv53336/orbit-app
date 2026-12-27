import { haversineKm } from "../geo";
import type { LatLng } from "../types";
import type { Fix, RawFix } from "./types";

/** A reading older than this is a place the phone remembers, not where it is now. */
export const MAX_FIX_AGE_MS = 120_000;
/** Rougher than this (metres) and it is an area, never a dot. */
export const ROUGH_M = 150;
/** Rougher than this and it says nothing useful: dropped. */
export const UNUSABLE_M = 5_000;

/** Sharing: at most one send in this time… */
export const SEND_EVERY_MS = 60_000;
/** …unless the phone has moved this far (metres)… */
export const SEND_MOVED_M = 50;
/** …and never more often than this, however fast it moves. */
export const SEND_MIN_GAP_MS = 15_000;

export function distanceM(a: LatLng, b: LatLng): number {
  return haversineKm(a, b) * 1000;
}

/** The reading before this one, as it arrived: tells a live stream from a remembered place. */
export interface Arrival {
  timestamp: number;
  receivedAt: number;
}

/**
 * Turns what the phone gave into a reading Orbit will use, or null. Thrown away: no accuracy, a place
 * that can't exist, a reading too rough to mean anything, and an old one (phones hand out the last place
 * they remember first, which is how a dot ends up across town).
 * A phone whose clock is wrong makes every reading look old or early: readings that keep coming in step
 * with the clock are live, so they are taken as measured now.
 */
export function cleanFix(raw: RawFix, receivedAt: number, prev?: Arrival | null): Fix | null {
  const { lat, lng, accuracy, timestamp } = raw;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > UNUSABLE_M) return null;
  const age = Number.isFinite(timestamp) ? receivedAt - timestamp : 0;
  if (age > MAX_FIX_AGE_MS) {
    const inStep = !!prev && timestamp > prev.timestamp && Math.abs(timestamp - prev.timestamp - (receivedAt - prev.receivedAt)) < 10_000;
    return inStep ? { lat, lng, accuracy, at: receivedAt } : null;
  }
  return { lat, lng, accuracy, at: receivedAt - Math.max(0, age) };
}

/**
 * Which reading to show. A much rougher reading that agrees with a sharp one from a moment ago is the
 * same place seen worse, so the sharp one stays; anything else replaces it.
 */
export function pickFix(prev: Fix | null, next: Fix): Fix {
  if (!prev) return next;
  const muchRougher = next.accuracy > 30 && next.accuracy > prev.accuracy * 2;
  if (muchRougher && next.at - prev.at < 30_000 && distanceM(prev, next) <= next.accuracy) return prev;
  return next;
}

export const isRough = (fix: Pick<Fix, "accuracy">): boolean => fix.accuracy > ROUGH_M;

/** Whether to send this reading: the first one, once a minute, or sooner after really moving. */
export function shouldSend(last: { fix: Fix; sentAt: number } | null, fix: Fix, now: number): boolean {
  if (!last) return true;
  const since = now - last.sentAt;
  if (since < SEND_MIN_GAP_MS) return false;
  if (since >= SEND_EVERY_MS) return true;
  // Moved for real: farther than the step, and farther than the two readings could be off by
  return distanceM(last.fix, fix) >= Math.max(SEND_MOVED_M, last.fix.accuracy + fix.accuracy);
}

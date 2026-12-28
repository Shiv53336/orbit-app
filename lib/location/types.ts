import type { LatLng, UserId } from "../types";

/**
 * Phone location in Orbit (docs/LOCATION.md). Only while Orbit is open on screen, only after the person
 * turns it on, and three uses:
 *   a. my own dot and "how far am I": nothing leaves the phone
 *   b. a traveller shares with the people who run the trip, for roll call
 *   c. the leader (or the bus) shows their own position to the group
 */

/** What the phone hands over: a place, how sure it is, and when it measured it. */
export interface RawFix extends LatLng {
  /** Metres. Missing or zero means the phone didn't say, and the reading is not used. */
  accuracy: number | null | undefined;
  /** When the phone says it measured it (ms) */
  timestamp: number;
}

/** A reading Orbit is willing to use. Accuracy and time travel with every position. */
export interface Fix extends LatLng {
  /** Metres: the true place is most likely within this distance */
  accuracy: number;
  /** When it was measured, by this phone's clock (ms) */
  at: number;
}

/** "leader": a traveller's position, for the people who run the trip. "group": the leader's or the bus's, for everyone on it. */
export type Audience = "leader" | "group";

/** A position someone chose to share, as others read it. Only the latest one per person exists. */
export interface SharedPosition extends LatLng {
  uid: UserId;
  accuracy: number;
  /** When the server took it (ms, the server's clock) */
  sentAt: number;
  /** How old the reading already was when it was sent (ms) */
  fixAge: number;
  /** After this (ms) nobody can read it, and the server removes it */
  until: number;
  /** The local date it was shared on, "YYYY-MM-DD" */
  day: string;
  /** Group positions only: whose it is */
  kind?: "leader" | "bus";
}

/** What may be said about the phone's location permission. "rough": approximate only (Android's choice). */
export type LocationAccess = "granted" | "rough" | "ask" | "denied" | "off" | "none";

export type LocationProblem = "denied" | "off" | "timeout" | "unavailable";

export class LocationError extends Error {
  constructor(public kind: LocationProblem) {
    super(`location: ${kind}`);
  }
}

/** "map": a dot on a map that is on screen. "share": slower, to spare the battery. */
export type WatchMode = "map" | "share";

/** The phone's location, behind one face: the browser's on the web, the Capacitor plugin in the Android app. */
export interface LocationProvider {
  /** Where permission stands. Never shows a system question. */
  access(): Promise<LocationAccess>;
  /** Shows the system question. Call it only from a tap, after Orbit's own explanation. */
  ask(): Promise<LocationAccess>;
  /** One fresh reading. Rejects with a LocationError; never asks for permission. */
  current(timeoutMs?: number): Promise<RawFix>;
  /** Readings until the returned function is called. Never asks for permission. */
  watch(mode: WatchMode, onFix: (raw: RawFix) => void, onError: (e: LocationError) => void): () => void;
}

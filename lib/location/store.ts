import { readJSON, writeJSON } from "../storage";
import type { UserId } from "../types";
import type { Audience, SharedPosition } from "./types";

/**
 * Where shared positions live. One record per person and trip, overwritten each time: only the latest
 * position exists, never a trail.
 *
 *   trips/{tripId}/positions/{uid}   a traveller's, for the people who run the trip
 *   trips/{tripId}/beacons/{uid}     the leader's or the bus's, for everyone on the trip
 *
 * Firestore in the real app (firestoreStore.ts, rules in firebase/firestore.rules); this phone's own
 * storage when Orbit runs without the cloud (NEXT_PUBLIC_REPO_PROVIDER=local).
 */

export interface ShareKey {
  tripId: string;
  uid: UserId;
  audience: Audience;
}

/** A position on its way out. The server stamps the time it took it. */
export interface Outgoing {
  lat: number;
  lng: number;
  accuracy: number;
  /** How old the reading is as it leaves (ms) */
  fixAge: number;
  until: number;
  day: string;
  kind?: "leader" | "bus";
}

/**
 * ok: the server has it. gone: the record was taken away (the leader ended the day). refused: the
 * server said no (the day is over, or this person is no longer on the trip). offline: not delivered,
 * and NOT kept to send later: a position that arrives late would look fresh.
 */
export type SendResult = "ok" | "gone" | "refused" | "offline";

export type Unsubscribe = () => void;

export interface LocationStore {
  /** Sharing begins: writes the first position, replacing any old record. */
  start(key: ShareKey, pos: Outgoing): Promise<SendResult>;
  /** A newer position over the old one. Only if the record still exists. */
  send(key: ShareKey, pos: Outgoing): Promise<SendResult>;
  /** Sharing stops: the stored position is deleted (kept to retry if there is no signal). */
  stop(key: ShareKey): Promise<void>;
  /** For the people who run the trip: every traveller's latest position that is still in its day. */
  listenPositions(tripId: string, cb: (list: SharedPosition[]) => void, onError?: (e: unknown) => void): Unsubscribe;
  /** For everyone on the trip: the leader's or the bus's position. */
  listenBeacons(tripId: string, cb: (list: SharedPosition[]) => void, onError?: (e: unknown) => void): Unsubscribe;
  /** The people who run the trip end the day: every traveller's stored position is deleted. */
  clearPositions(tripId: string): Promise<void>;
}

export const collectionOf = (audience: Audience): "positions" | "beacons" => (audience === "leader" ? "positions" : "beacons");

/** Positions still in their day, newest first. */
export function stillReadable(list: SharedPosition[], now: number): SharedPosition[] {
  return list.filter((p) => p.until > now).sort((a, b) => b.sentAt - a.sentAt);
}

const LOCAL_KEY = "orbit.v1.positions";
type LocalAll = Record<string, Partial<Record<"positions" | "beacons", Record<string, SharedPosition>>>>;

/** Without the cloud: this browser only (profiles on one device), so the screens can be tried. */
export class LocalLocationStore implements LocationStore {
  private listeners = new Set<() => void>();

  constructor(private now: () => number = Date.now) {
    if (typeof window !== "undefined") window.addEventListener("storage", (e) => e.key === LOCAL_KEY && this.changed());
  }

  private all(): LocalAll {
    return readJSON<LocalAll>(LOCAL_KEY, {});
  }
  private changed() {
    for (const l of [...this.listeners]) l();
  }
  private put(key: ShareKey, pos: Outgoing | null, onlyIfThere: boolean): SendResult {
    const all = this.all();
    const col = collectionOf(key.audience);
    const records = { ...(all[key.tripId]?.[col] ?? {}) };
    if (onlyIfThere && !records[key.uid]) return "gone";
    if (pos) records[key.uid] = { uid: key.uid, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, fixAge: pos.fixAge, sentAt: this.now(), until: pos.until, day: pos.day, ...(pos.kind ? { kind: pos.kind } : {}) };
    else delete records[key.uid];
    writeJSON(LOCAL_KEY, { ...all, [key.tripId]: { ...all[key.tripId], [col]: records } });
    this.changed();
    return "ok";
  }

  async start(key: ShareKey, pos: Outgoing) {
    return this.put(key, pos, false);
  }
  async send(key: ShareKey, pos: Outgoing) {
    return this.put(key, pos, true);
  }
  async stop(key: ShareKey) {
    this.put(key, null, false);
  }
  private listen(tripId: string, col: "positions" | "beacons", cb: (list: SharedPosition[]) => void): Unsubscribe {
    const emit = () => cb(stillReadable(Object.values(this.all()[tripId]?.[col] ?? {}), this.now()));
    this.listeners.add(emit);
    emit();
    return () => void this.listeners.delete(emit);
  }
  listenPositions(tripId: string, cb: (list: SharedPosition[]) => void) {
    return this.listen(tripId, "positions", cb);
  }
  listenBeacons(tripId: string, cb: (list: SharedPosition[]) => void) {
    return this.listen(tripId, "beacons", cb);
  }
  async clearPositions(tripId: string) {
    const all = this.all();
    writeJSON(LOCAL_KEY, { ...all, [tripId]: { ...all[tripId], positions: {} } });
    this.changed();
  }
}

let instance: LocationStore | null = null;
let loading: Promise<LocationStore> | null = null;

/** The store for this build. Firestore's code is loaded only when location is first used. */
export function locationStore(): Promise<LocationStore> {
  if (instance) return Promise.resolve(instance);
  if (process.env.NEXT_PUBLIC_REPO_PROVIDER === "local") return Promise.resolve((instance = new LocalLocationStore()));
  return (loading ??= import("./firestoreStore").then((m) => (instance = new m.FirestoreLocationStore())));
}

/** Tests and the browser check: put another store in its place (null puts the real one back). */
export function setLocationStore(s: LocationStore | null): void {
  instance = s;
  loading = null;
}

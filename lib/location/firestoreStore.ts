import { collection, deleteDoc, doc, getDocFromServer, getDocs, onSnapshot, query, runTransaction, serverTimestamp, Timestamp, where, writeBatch, type DocumentData, type Firestore } from "firebase/firestore";
import { firebaseDb } from "../firebase";
import { collectionOf, stillReadable, type LocationStore, type Outgoing, type SendResult, type ShareKey, type Unsubscribe } from "./store";
import type { SharedPosition } from "./types";

/**
 * A list may only ask for positions whose day has not ended (the rules refuse anything else), and it is
 * compared with the server's clock. Asking from a little ahead leaves room for a phone whose clock runs
 * slow; a phone further off than the wider margin is told to check its clock.
 */
const MARGINS_MS = [2 * 60_000, 30 * 60_000];

/** What the server said, from a Firestore error. */
export function resultOf(err: unknown): SendResult {
  const code = String((err as { code?: string })?.code ?? "");
  if (code.endsWith("not-found")) return "gone";
  if (code.endsWith("permission-denied") || code.endsWith("invalid-argument") || code.endsWith("failed-precondition")) return "refused";
  return "offline";
}

/** The record as stored: short names, the server's time, and `until` as a time the server can expire on. */
export function toRecord(key: ShareKey, pos: Outgoing): DocumentData {
  return { uid: key.uid, lat: pos.lat, lng: pos.lng, acc: Math.max(1, Math.round(pos.accuracy)), age: Math.max(0, Math.round(pos.fixAge)), at: serverTimestamp(), until: Timestamp.fromMillis(pos.until), day: pos.day, ...(key.audience === "group" ? { kind: pos.kind ?? "leader" } : {}) };
}

/** The record as read; null when it isn't a whole position (never shown as one). */
export function fromRecord(d: DocumentData | undefined): SharedPosition | null {
  if (!d || typeof d.uid !== "string" || typeof d.lat !== "number" || typeof d.lng !== "number" || typeof d.acc !== "number") return null;
  const at = d.at?.toMillis?.();
  const until = d.until?.toMillis?.();
  if (typeof at !== "number" || typeof until !== "number") return null;
  return { uid: d.uid, lat: d.lat, lng: d.lng, accuracy: d.acc, fixAge: typeof d.age === "number" ? d.age : 0, sentAt: at, until, day: String(d.day ?? ""), ...(d.kind === "leader" || d.kind === "bus" ? { kind: d.kind } : {}) };
}

export class FirestoreLocationStore implements LocationStore {
  constructor(
    private db: () => Firestore = firebaseDb,
    private now: () => number = Date.now,
  ) {}

  private ref(key: ShareKey) {
    return doc(this.db(), "trips", key.tripId, collectionOf(key.audience), key.uid);
  }

  /**
   * In a transaction, tried once: it reaches the server now or fails. An ordinary write would wait on the
   * phone with no signal and arrive later looking like a fresh position.
   */
  private async put(key: ShareKey, pos: Outgoing, onlyIfThere: boolean): Promise<SendResult> {
    const ref = this.ref(key);
    const rec = toRecord(key, pos);
    try {
      await runTransaction(
        this.db(),
        async (tx) => {
          if (!onlyIfThere) return void tx.set(ref, rec);
          const { until: _until, day: _day, uid: _uid, kind: _kind, ...moving } = rec;
          tx.update(ref, moving);
        },
        { maxAttempts: 1 },
      );
      return "ok";
    } catch (e) {
      const result = resultOf(e);
      // The server refuses an update the same way whether the record's day is over or the record is
      // gone. Only then, look: a missing record means the leader ended the day.
      if (onlyIfThere && result === "refused") {
        try {
          if (!(await getDocFromServer(ref)).exists()) return "gone";
        } catch {
          /* still there and past its day, or no signal: refused stands */
        }
      }
      return result;
    }
  }

  start(key: ShareKey, pos: Outgoing) {
    return this.put(key, pos, false);
  }
  send(key: ShareKey, pos: Outgoing) {
    return this.put(key, pos, true);
  }
  /** An ordinary delete: with no signal it waits on the phone and goes when there is one. */
  async stop(key: ShareKey) {
    await deleteDoc(this.ref(key)).catch(() => undefined);
  }

  private listen(tripId: string, col: "positions" | "beacons", cb: (list: SharedPosition[]) => void, onError?: (e: unknown) => void): Unsubscribe {
    let off: Unsubscribe = () => undefined;
    let ended = false;
    const open = (attempt: number) => {
      const from = Timestamp.fromMillis(this.now() + MARGINS_MS[attempt]);
      off = onSnapshot(
        query(collection(this.db(), "trips", tripId, col), where("until", ">", from)),
        { includeMetadataChanges: false },
        (snap) => cb(stillReadable(snap.docs.map((d) => fromRecord(d.data({ serverTimestamps: "estimate" }))).filter((p): p is SharedPosition => !!p), this.now())),
        (err) => {
          if (ended) return;
          if (resultOf(err) === "refused" && attempt + 1 < MARGINS_MS.length) open(attempt + 1);
          else onError?.(err);
        },
      );
    };
    open(0);
    return () => {
      ended = true;
      off();
    };
  }
  listenPositions(tripId: string, cb: (list: SharedPosition[]) => void, onError?: (e: unknown) => void) {
    return this.listen(tripId, "positions", cb, onError);
  }
  listenBeacons(tripId: string, cb: (list: SharedPosition[]) => void, onError?: (e: unknown) => void) {
    return this.listen(tripId, "beacons", cb, onError);
  }

  async clearPositions(tripId: string) {
    const col = collection(this.db(), "trips", tripId, "positions");
    const snap = await getDocs(query(col, where("until", ">", Timestamp.fromMillis(this.now() + MARGINS_MS[0]))));
    const batch = writeBatch(this.db());
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

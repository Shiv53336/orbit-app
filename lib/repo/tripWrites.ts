import { applyChange, joinChanges, same, type TripChange } from "../merge";
import type { Trip, UserId } from "../types";

/**
 * Changes to a trip document on their way to the server.
 *
 * Each change is kept on the phone (it survives a restart), shown at once on top of what the server
 * last sent (`overlay`), and sent as a merge into the trip as it is on the server at that moment
 * (lib/merge.ts). With no signal it waits; hours later it adds to what others did meanwhile instead
 * of replacing it.
 */

interface Waiting extends TripChange {
  id: string;
  uid: UserId;
  tripId: string;
  /** What the trip was called, to say so if the change is refused once the trip is gone */
  name?: string;
  at: number;
}

export interface TripWritesDeps {
  uid(): UserId | null;
  /** Reads the trip on the server and writes what `merge` returns, in one transaction. */
  commit(tripId: string, merge: (server: Trip) => Partial<Trip>): Promise<void>;
  load(): Waiting[];
  save(list: Waiting[]): void;
  /** A trip's waiting changes are different now: show it again */
  changed(tripId: string): void;
  /** The server refused a change for good, after the screen had moved on */
  lost(error: unknown, tripId: string, name?: string): void;
  /** There is a connection, and this person is the one signed in to the server */
  ready(uid: UserId): boolean;
  newId(): string;
}

/** The server will never take this change, however often it is sent. */
export function refused(e: unknown): boolean {
  const code = String((e as { code?: string })?.code ?? "").replace(/^firestore\//, "");
  return ["permission-denied", "not-found", "invalid-argument", "out-of-range"].includes(code);
}

/**
 * A merged change as the server takes it. A field that was emptied (Undo after the trip's first hotel) is removed there:
 * left out, as a missing key inside a value is, it stayed on the server and came back to every screen.
 */
export function forServer(patch: Partial<Trip>, clean: <T>(value: T) => T, remove: unknown): Record<string, unknown> {
  return Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? remove : clean(v)]));
}

/** How long a saved change stays on top while its snapshot is on the way back. */
const SETTLE_MS = 4000;

export class TripWrites {
  private queue: Waiting[];
  /** Saved on the server, not seen in a snapshot yet */
  private settling: Waiting[] = [];
  private sending = new Map<string, Promise<void>>();
  /** The change being sent right now: later edits must not be folded into it */
  private inFlight = new Set<string>();
  private results = new Map<string, { resolve: () => void; reject: (e: unknown) => void }>();

  constructor(private deps: TripWritesDeps) {
    this.queue = deps.load();
  }

  private store() {
    this.deps.save(this.queue);
  }

  waiting(tripId?: string): number {
    const uid = this.deps.uid();
    return this.queue.filter((w) => w.uid === uid && (!tripId || w.tripId === tripId)).length;
  }

  /** The trip with this person's own unsent (or just sent) changes on top. */
  overlay(trip: Trip): Trip {
    const uid = this.deps.uid();
    let out = trip;
    for (const w of [...this.settling, ...this.queue]) if (w.tripId === trip.id && w.uid === uid) out = { ...out, ...applyChange(w, out) };
    return out;
  }

  /** The server's version arrived: saved changes it already holds no longer need to be shown on top. */
  seen(trip: Trip) {
    if (!this.settling.length) return;
    this.settling = this.settling.filter((w) => w.tripId !== trip.id || !same({ ...trip, ...applyChange(w, trip) }, trip));
  }

  /**
   * Records a change made from `base` (the trip as the person saw it) and starts sending it.
   * Settles when the server has it, or rejects when the server refuses it.
   */
  write(tripId: string, base: Trip, patch: Partial<Trip>): Promise<void> {
    const uid = this.deps.uid();
    if (!uid) return Promise.reject(new Error("Sign in first"));
    const change: TripChange = { before: {}, after: {} };
    for (const k of Object.keys(patch) as (keyof Trip)[]) {
      if (same(base[k], patch[k])) continue;
      Object.assign(change.before, { [k]: base[k] });
      Object.assign(change.after, { [k]: patch[k] });
    }
    if (!Object.keys(change.after).length) return Promise.resolve();

    const last = this.queue.filter((w) => w.tripId === tripId && w.uid === uid).at(-1);
    const joined = last && !this.inFlight.has(last.id) ? joinChanges(last, change) : null;
    const entry: Waiting = { ...(joined ?? change), id: this.deps.newId(), uid, tripId, name: base.name, at: Date.now() };
    const done = new Promise<void>((resolve, reject) => this.results.set(entry.id, { resolve, reject }));
    if (joined && last) {
      const earlier = this.results.get(last.id);
      if (earlier) done.then(earlier.resolve, earlier.reject);
      this.results.delete(last.id);
      this.queue = this.queue.map((w) => (w === last ? entry : w));
    } else this.queue = [...this.queue, entry];
    this.store();
    this.deps.changed(tripId);
    void this.flush(tripId);
    return done;
  }

  /** Forget everything waiting for a trip (it was deleted, or this person left it). */
  drop(tripId: string) {
    this.queue = this.queue.filter((w) => w.tripId !== tripId);
    this.settling = this.settling.filter((w) => w.tripId !== tripId);
    this.store();
  }

  flushAll(): Promise<void> {
    const uid = this.deps.uid();
    return Promise.all([...new Set(this.queue.filter((w) => w.uid === uid).map((w) => w.tripId))].map((t) => this.flush(t))).then(() => undefined);
  }

  /** Sends a trip's changes one after another. */
  flush(tripId: string): Promise<void> {
    const running = this.sending.get(tripId);
    if (running) return running;
    // Cleared in the same step that finds nothing left, so a change made right then starts a new run
    let ended = false;
    const p = this.drain(tripId, () => {
      ended = true;
      this.sending.delete(tripId);
    });
    if (!ended) this.sending.set(tripId, p);
    return p;
  }

  private async drain(tripId: string, end: () => void): Promise<void> {
    for (;;) {
      const uid = this.deps.uid();
      const next = this.queue.find((w) => w.tripId === tripId && w.uid === uid);
      if (!next || !this.deps.ready(next.uid)) return end();
      this.inFlight.add(next.id);
      try {
        await this.deps.commit(tripId, (server) => ({ ...applyChange(next, server), updatedAt: Date.now() }));
        this.finish(next, true);
        this.results.get(next.id)?.resolve();
      } catch (e) {
        if (!refused(e)) return end(); // no signal or a busy server: it stays in the queue for the next flush
        this.finish(next, false);
        const waiter = this.results.get(next.id);
        if (waiter) waiter.reject(e);
        else this.deps.lost(e, next.tripId, next.name);
      } finally {
        this.inFlight.delete(next.id);
        if (!this.queue.includes(next)) this.results.delete(next.id);
      }
    }
  }

  private finish(w: Waiting, saved: boolean) {
    this.queue = this.queue.filter((x) => x !== w);
    this.store();
    if (saved) {
      this.settling = [...this.settling, w];
      setTimeout(() => {
        if (!this.settling.includes(w)) return;
        this.settling = this.settling.filter((x) => x !== w);
        this.deps.changed(w.tripId);
      }, SETTLE_MS);
    }
    this.deps.changed(w.tripId);
  }
}

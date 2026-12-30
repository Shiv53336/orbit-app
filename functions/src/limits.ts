import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

/**
 * A limit that holds across server instances and restarts, for the calls someone could use to guess invite
 * codes. The in-memory limiter (lib/invites.ts makeLimiter) forgets on every cold start and counts per
 * instance, so five instances gave five times the tries.
 *
 *   rateLimits/{name}_{hash of the key}  -> { start, count, expireAt }   (server-only; see firestore.rules)
 *
 * One window at a time: the first try opens it, and it closes `windowMs` later. `expireAt` lets Firestore
 * delete the document by itself a day after that (TTL policy in firebase/firestore.indexes.json).
 */

const DAY = 86_400_000;

export interface DurableLimiter {
  /** Counts one try. True when the key is already over its limit, and the try is then not counted. */
  hit(key: string, now?: number): Promise<boolean>;
  /** Whether the key is over its limit, without counting a try. */
  over(key: string, now?: number): Promise<boolean>;
}

export function durableLimiter(db: () => Firestore, name: string, max: number, windowMs: number): DurableLimiter {
  // The key is a user id or an address: hashed, so the document id is safe and holds neither
  const refOf = (key: string) => db().collection("rateLimits").doc(`${name}_${createHash("sha256").update(key).digest("hex").slice(0, 32)}`);
  const read = (raw: unknown, now: number) => {
    const d = raw as { start?: unknown; count?: unknown } | undefined;
    const open = typeof d?.start === "number" && now - d.start < windowMs;
    return { start: open ? (d!.start as number) : now, count: open && typeof d!.count === "number" ? d!.count : 0 };
  };
  return {
    async over(key: string, now = Date.now()): Promise<boolean> {
      return read((await refOf(key).get()).data(), now).count >= max;
    },
    async hit(key: string, now = Date.now()): Promise<boolean> {
      const ref = refOf(key);
      return db().runTransaction(async (tx) => {
        const { start, count } = read((await tx.get(ref)).data(), now);
        if (count >= max) return true;
        tx.set(ref, { start, count: count + 1, expireAt: new Date(start + windowMs + DAY) });
        return false;
      });
    },
  };
}

/**
 * The quick in-memory check first, then the durable one. If the durable store can't be reached the call goes
 * ahead on the in-memory limit alone: a database hiccup must not lock everyone out of joining a trip.
 */
export async function overLimit(quick: { hit(key: string, now?: number): boolean }, durable: DurableLimiter, key: string, now = Date.now()): Promise<boolean> {
  if (quick.hit(key, now)) return true;
  try {
    return await durable.hit(key, now);
  } catch (e) {
    console.error("rate limit store unavailable", (e as Error)?.message ?? e);
    return false;
  }
}

/**
 * For looking up an invite before signing in, by address. A whole bus on one hotel's wifi (or one mobile network's
 * shared address) opens the same good link within minutes, so only codes that find nothing count against the address.
 * `quick` holds every look while it is under way, so a burst of guesses can't slip through before the first one is counted.
 * Returns null when the address is over its limit.
 */
export async function countingMisses<T>(
  quick: { hit(key: string, now?: number): boolean; undo(key: string, now: number): void },
  misses: DurableLimiter,
  key: string,
  look: () => Promise<T>,
  missed: (found: T) => boolean,
  now = Date.now(),
): Promise<{ found: T } | null> {
  if (quick.hit(key, now)) return null;
  const store = (e: unknown) => (console.error("rate limit store unavailable", (e as Error)?.message ?? e), false);
  if (await misses.over(key, now).catch(store)) return null;
  let found: T;
  try {
    found = await look();
  } catch (e) {
    quick.undo(key, now);
    throw e;
  }
  if (missed(found)) await misses.hit(key, now).catch(store);
  else quick.undo(key, now);
  return { found };
}

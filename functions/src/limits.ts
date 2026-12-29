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
}

export function durableLimiter(db: () => Firestore, name: string, max: number, windowMs: number): DurableLimiter {
  return {
    async hit(key: string, now = Date.now()): Promise<boolean> {
      // The key is a user id or an address: hashed, so the document id is safe and holds neither
      const id = `${name}_${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
      const store = db();
      const ref = store.collection("rateLimits").doc(id);
      return store.runTransaction(async (tx) => {
        const d = (await tx.get(ref)).data() as { start?: unknown; count?: unknown } | undefined;
        const open = typeof d?.start === "number" && now - d.start < windowMs;
        const start = open ? (d!.start as number) : now;
        const count = open && typeof d!.count === "number" ? d!.count : 0;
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

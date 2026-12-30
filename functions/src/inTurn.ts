/**
 * Changes to one trip, one after another. A whole bus taps the invite in the same minute and every join rewrites the
 * same trip record: all at once they wait for each other's lock in the database until most of them time out.
 * Here they queue in memory, so on one server each finds the record free. Several servers can still meet on it:
 * a change the database turned away for that is tried again after a short, uneven wait.
 */

const lines = new Map<string, Promise<unknown>>();

/** gRPC ABORTED: someone else held the record. Nothing was written, so it is safe to try again. */
const aborted = (e: unknown) => (e as { code?: unknown } | null)?.code === 10;

const TRIES = 4;

export async function inTurn<T>(key: string, change: () => Promise<T>, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<T> {
  const attempt = async (): Promise<T> => {
    for (let n = 1; ; n++) {
      try {
        return await change();
      } catch (e) {
        if (n >= TRIES || !aborted(e)) throw e;
        await wait(100 * 2 ** n * (0.5 + Math.random()));
      }
    }
  };
  const before = lines.get(key) ?? Promise.resolve();
  const mine = before.then(attempt, attempt);
  lines.set(key, mine);
  try {
    return await mine;
  } finally {
    // The last one out leaves nothing behind
    if (lines.get(key) === mine) lines.delete(key);
  }
}

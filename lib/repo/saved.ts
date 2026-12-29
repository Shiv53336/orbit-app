/** Fired when the server refused a change after the screen had already moved on (OrbitApp shows it). */
export const SAVE_FAILED = "orbit:save-failed";
export interface SaveFailed {
  error: unknown;
  /** The trip it was made on, and its name where it is known */
  tripId?: string;
  name?: string;
}
export function saveFailed(detail: SaveFailed) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SAVE_FAILED, { detail }));
}

/** What the person is told. `gone`: they can't open the trip any more; null: not known. */
export function saveFailedWords(name: string | undefined, gone: boolean | null): string {
  const trip = name ? `"${name}"` : "The trip you changed";
  if (gone) return `${trip} was deleted, or you are no longer on it. Your last change to it wasn't saved.`;
  return name ? `A change to "${name}" couldn't be saved. Open the trip and check it.` : "One change couldn't be saved. Open the trip and check it.";
}

const ACK_MS = 1000;
const QUIET_MS = 30_000;
/** After a write that got no answer in time, the next ones in the same half minute don't wait either. */
let quietUntil = 0;

/**
 * Firestore keeps a write on the phone at once, but its promise settles only when the server answers:
 * never, with no signal. Wait a moment for a refusal, then carry on; a refusal that comes later is
 * announced with SAVE_FAILED instead, with the trip it was for.
 */
export function saved(write: Promise<unknown>, tripId?: string): Promise<void> {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return new Promise<void>((resolve, reject) => {
    let state: "waiting" | "answered" | "late" = "waiting";
    const timer = setTimeout(
      () => {
        if (state !== "waiting") return;
        state = "late";
        if (!offline) quietUntil = Date.now() + QUIET_MS;
        resolve();
      },
      offline || Date.now() < quietUntil ? 0 : ACK_MS,
    );
    write.then(
      () => {
        quietUntil = 0;
        if (state !== "waiting") return;
        state = "answered";
        clearTimeout(timer);
        resolve();
      },
      (e) => {
        if (state === "late") {
          saveFailed({ error: e, tripId });
          return;
        }
        state = "answered";
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

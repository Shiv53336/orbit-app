/** Fired when the server refused a change after the screen had already moved on (OrbitApp shows it). */
export const SAVE_FAILED = "orbit:save-failed";

const ACK_MS = 1000;
const QUIET_MS = 30_000;
/** After a write that got no answer in time, the next ones in the same half minute don't wait either. */
let quietUntil = 0;

/**
 * Firestore keeps a write on the phone at once, but its promise settles only when the server answers:
 * never, with no signal. Wait a moment for a refusal, then carry on; a refusal that comes later is
 * announced with SAVE_FAILED instead.
 */
export function saved(write: Promise<unknown>): Promise<void> {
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
          if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SAVE_FAILED, { detail: e }));
          return;
        }
        state = "answered";
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

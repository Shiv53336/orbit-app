/**
 * A screen that is not in the first load (components/late.tsx). It is a file of the build like any other: the Android app
 * has it inside, and the website's offline helper keeps it, so it opens with no signal too.
 */
export interface LatePart<T> {
  /** The screen, once it is here */
  now: () => T | null;
  /** Fetches it, once however often it is asked for. After a failure the next call tries again */
  load: () => Promise<T>;
}

export function latePart<T>(get: () => Promise<T>): LatePart<T> {
  let here: T | null = null;
  let coming: Promise<T> | null = null;
  return {
    now: () => here,
    load: () =>
      (coming ??= get().then(
        (part) => (here = part),
        (e: unknown) => {
          coming = null;
          throw e;
        },
      )),
  };
}

const RELOAD_KEY = "orbit.v1.partReload";
const AGAIN_AFTER = 5 * 60_000;

/**
 * A page left open while a new Orbit was put on the site asks for a file that is gone: opening it again cures that. Once,
 * so a file that really can't be had never sends the page round and round, and not without a signal.
 */
export function mayReload(store: Pick<Storage, "getItem" | "setItem">, now: number, online: boolean): boolean {
  if (!online) return false;
  try {
    const last = Number(store.getItem(RELOAD_KEY));
    if (last && now - last < AGAIN_AFTER) return false;
    store.setItem(RELOAD_KEY, String(now));
    return true;
  } catch {
    return false; // nowhere to note it: it might never stop
  }
}

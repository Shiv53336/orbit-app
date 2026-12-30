import { PLAY_STORE_URL } from "./legal";
import { codeFromLink, inviteLink } from "./router";

/**
 * An invite that outlasts installing the app. The /join page sends people to Google Play with the invite code in
 * the store link (`referrer`), Play keeps it, and the app reads it back the first time it opens (InstallPlugin.java).
 * Without this, someone who installed Orbit from an invite landed on the welcome screens and had to find the link again.
 */

/** What Play is given to keep, and the app looks for in the answer */
const PARAM = "orbit_join";

/** An install begun longer ago than this: the invite is from another time, and opening it would only surprise */
const FRESH_MS = 30 * 86_400_000;

/** Unset: Play hasn't been asked yet. "": nothing is waiting. A code: that invite was not answered yet. */
const KEY = "orbit.installInvite";

export interface InstallReferrer {
  /** What the store link carried; Play fills in its own words when there was nothing */
  referrer?: string;
  /** When the install began, in seconds; 0 when Play doesn't know */
  begunAt?: number;
}

/** Orbit on Google Play, with the invite to open after installing. */
export function playStoreInvite(code: string): string {
  return `${PLAY_STORE_URL}&referrer=${encodeURIComponent(`${PARAM}=${code}`)}`;
}

/** The invite code in what Play kept, or null: most installs have none. */
export function codeFromReferrer(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  // Some stores and browsers hand it over still encoded
  const plain = /%3D/i.test(referrer) ? referrer.replace(/%3D/gi, "=").replace(/%26/g, "&") : referrer;
  const code = new URLSearchParams(plain).get(PARAM);
  return code && /^ORB-[A-Z0-9]{2,12}$/i.test(code) ? codeFromLink(inviteLink(code)) : null;
}

type Store = Pick<Storage, "getItem" | "setItem">;

/**
 * The invite this phone installed Orbit for, until it is answered (installInviteDone). Play is asked once; when it
 * can't be reached, again on the next start.
 */
export async function installInvite(read: () => Promise<InstallReferrer>, store: Store, now = Date.now()): Promise<string | null> {
  const kept = store.getItem(KEY);
  if (kept !== null) return kept || null;
  let got: InstallReferrer;
  try {
    got = await read();
  } catch {
    return null;
  }
  // An invite link opened, or was answered, while Play was still looking
  if (store.getItem(KEY) !== null) return null;
  const old = !!got.begunAt && now - got.begunAt * 1000 > FRESH_MS;
  const code = old ? null : codeFromReferrer(got.referrer);
  store.setItem(KEY, code ?? "");
  return code;
}

/** The invite was joined, asked for or put away, or another link was opened instead: it doesn't come back. */
export function installInviteDone(store: Store) {
  store.setItem(KEY, "");
}

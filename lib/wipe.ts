import { clear, createStore } from "idb-keyval";
import { wipeAdding } from "./inbox";
import { installInviteDone } from "./installInvite";

/** localStorage keys kept after a wipe: appearance and "intro already seen", nothing personal. */
const KEEP = new Set(["orbit.v1.prefs", "orbit.v1.introSeen"]);

/** Set before the reload that follows an account deletion, read once by the app. */
export const DELETED_FLAG = "orbit.accountDeleted";

/**
 * Removes everything Orbit keeps on this phone: trips, profile, upload queue,
 * cached photos and vault files, and (Firebase mode) Firestore's offline cache.
 * Firestore can't be used again afterwards, so the caller reloads the page.
 */
export async function wipeLocalData(opts: { firestore: boolean }): Promise<void> {
  if (opts.firestore) {
    try {
      const [{ firebaseDb }, { terminate, clearIndexedDbPersistence }] = await Promise.all([import("./firebase"), import("firebase/firestore")]);
      const db = firebaseDb();
      await terminate(db);
      await clearIndexedDbPersistence(db);
    } catch {
      /* Cache already gone or never opened. */
    }
  }

  try {
    if (typeof indexedDB !== "undefined") {
      await clear(createStore("orbit-blobs", "blobs"));
      await wipeAdding();
      // Trip packs: saved maps and the packs' copies of plans and contacts (lib/tripPack/store.ts)
      await clear(createStore("orbit-packs", "pieces"));
    }
  } catch {
    /* No IndexedDB here. */
  }

  try {
    const ls = window.localStorage;
    for (const key of Object.keys(ls)) if (key.startsWith("orbit.") && !KEEP.has(key)) ls.removeItem(key);
    // Google Play still remembers the invite Orbit was installed for: it was the last person's
    installInviteDone(ls);
  } catch {
    /* localStorage blocked. */
  }
}

/**
 * Does signing out clear this phone's copy? Yes for an account kept in the cloud once everything has been
 * uploaded: nothing is lost, and a shared or borrowed phone keeps no trips, photos or vault files of the
 * person who left. A profile that lives only on the phone, or one with changes still waiting, keeps its data.
 */
export function signOutClears(cloud: boolean, allSaved: boolean): boolean {
  return cloud && allSaved;
}


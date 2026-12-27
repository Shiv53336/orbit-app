import { readJSON, removeKey, writeJSON } from "../storage";
import type { UserId } from "../types";
import { parseForm } from "./form";
import { LocalSafety, SAFETY_KEY, defaultFormKey, draftKey, draftKeysOf, type Draft } from "./store";
import type { SafetyForm } from "./types";

/**
 * What this phone keeps for the safety file: the whole file in the local build, and in every build a
 * half-filled form and the agency's own starting form. No Firebase here, so the local repository can use it.
 */

export const isLocalOnly = () => process.env.NEXT_PUBLIC_REPO_PROVIDER === "local";

let local: LocalSafety | null = null;

export function localSafety(): LocalSafety {
  if (!local) {
    const made = new LocalSafety({ read: () => readJSON(SAFETY_KEY, {}), write: (all) => void writeJSON(SAFETY_KEY, all) });
    local = made;
    if (typeof window !== "undefined") window.addEventListener("storage", (e) => e.key === SAFETY_KEY && made.changed());
  }
  return local;
}

/** A trip was deleted on this phone: what the phone kept for its safety file goes too (the server removes the rest with the trip). */
export function forgetSafety(tripId: string): void {
  localSafety().forget(tripId);
  try {
    for (const k of draftKeysOf(tripId, Object.keys(window.localStorage))) removeKey(k);
  } catch {
    /* no localStorage here: nothing was kept */
  }
}

export function readDraft(tripId: string, memberId: string): Draft | null {
  const d = readJSON<Draft | null>(draftKey(tripId, memberId), null);
  return d && typeof d === "object" && typeof d.key === "string" && d.answers && typeof d.answers === "object" ? d : null;
}

export function saveDraft(tripId: string, memberId: string, draft: Draft): void {
  writeJSON(draftKey(tripId, memberId), draft);
}

export function clearDraft(tripId: string, memberId: string): void {
  removeKey(draftKey(tripId, memberId));
}

/** The agency's own form on this phone (lib/safetyFile/cloud.ts saves it to the owner's account too). */
export function readDefaultForm(uid: UserId): SafetyForm | null {
  return parseForm(readJSON<unknown>(defaultFormKey(uid), null));
}

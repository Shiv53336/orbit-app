"use client";

import { useSyncExternalStore } from "react";

/**
 * What the login flow shows after sign-in, before handing over to the app:
 *   pending   – profile is being saved / invite is being acted on
 *   welcome   – "Welcome, Shiv! You're in." (joined: came in through an open invite)
 *   requested – "Access Requested" for an approval-only invite
 * null = flow finished; the Router shows the app.
 */
export type Outcome =
  | { kind: "pending" }
  | { kind: "welcome"; tripId: string | null; joined: boolean }
  | { kind: "requested"; tripId: string };

let outcome: Outcome | null = null;
const listeners = new Set<() => void>();

export function setOutcome(next: Outcome | null) {
  outcome = next;
  listeners.forEach((l) => l());
}

export function useOutcome(): Outcome | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => outcome,
    () => null,
  );
}

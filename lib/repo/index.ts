import { FirebaseRepository } from "./firebase";
import { LocalRepository } from "./local";
import type { Repository } from "./types";

export type { Repository, NewTripInput, TripPatch, Unsubscribe } from "./types";

let instance: Repository | null = null;

/**
 * The single data access point for the UI.
 * Uses Firestore (FirebaseRepository) by default; set NEXT_PUBLIC_REPO_PROVIDER=local for v0 local-only storage.
 */
export function repo(): Repository {
  if (!instance) {
    instance = process.env.NEXT_PUBLIC_REPO_PROVIDER === "local" ? new LocalRepository() : new FirebaseRepository();
  }
  return instance;
}

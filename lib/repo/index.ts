import { LocalRepository } from "./local";
import type { Repository } from "./types";

export type { Repository, NewTripInput, TripPatch, Unsubscribe } from "./types";

let instance: Repository | null = null;

/**
 * The single data access point for the UI.
 * Firebase phase: return `new FirebaseRepository()` here (behind an env flag).
 */
export function repo(): Repository {
  if (!instance) instance = new LocalRepository();
  return instance;
}

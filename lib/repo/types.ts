import type { AppUser, CollectionMap, CollectionName, Day, Trip, TripTheme, UserId } from "../types";

export type Unsubscribe = () => void;

export interface NewTripInput {
  name: string;
  startDate: string;
  dayCount: number;
  travelerNames: string[];
  theme: TripTheme;
  /** Optional pre-built itinerary (used by the demo seed) */
  days?: Day[];
}

export type TripPatch = Partial<Pick<Trip, "name" | "startDate" | "days" | "members" | "theme">>;

/**
 * Everything the UI needs from storage. v0 ships LocalRepository
 * (localStorage + IndexedDB). FirebaseRepository implements the same
 * interface with Firestore listeners + Cloud Storage, and the screens
 * don't change.
 */
export interface Repository {
  readonly kind: "local" | "firebase";

  /** Only trips where userId is a member — the isolation boundary. */
  listenMyTrips(userId: UserId, cb: (trips: Trip[]) => void): Unsubscribe;
  listenTrip(tripId: string, cb: (trip: Trip | null) => void): Unsubscribe;

  createTrip(input: NewTripInput, owner: AppUser): Promise<Trip>;
  updateTrip(tripId: string, patch: TripPatch): Promise<void>;
  deleteTrip(tripId: string): Promise<void>;

  findTripByCode(code: string): Promise<Trip | null>;
  /** claimMemberId: an unjoined traveler slot to take over, or null to join as a new member */
  joinTrip(tripId: string, user: AppUser, claimMemberId: string | null): Promise<void>;
  leaveTrip(tripId: string, user: AppUser): Promise<void>;

  listen<K extends CollectionName>(tripId: string, name: K, cb: (items: CollectionMap[K][]) => void): Unsubscribe;
  add<K extends CollectionName>(tripId: string, name: K, item: CollectionMap[K]): Promise<void>;
  update<K extends CollectionName>(tripId: string, name: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void>;
  remove<K extends CollectionName>(tripId: string, name: K, id: string): Promise<void>;

  putBlob(key: string, blob: Blob): Promise<void>;
  getBlob(key: string): Promise<Blob | undefined>;
  deleteBlob(key: string): Promise<void>;
}

import type { TripPlan } from "../plans";
import type { Photo } from "../types";
import type { AppUser, CollectionMap, CollectionName, Day, Destination, Trip, TripAgency, TripBadge, TripFeedback, TripTheme, UserId } from "../types";

export type Unsubscribe = () => void;

export interface NewTripInput {
  name: string;
  startDate: string;
  dayCount: number;
  travelerNames: string[];
  theme: TripTheme;
  badge?: TripBadge;
  /** Optional pre-built itinerary */
  days?: Day[];
  /** A trip to several places, with the days spent in each */
  destinations?: Destination[];
  /** Set when an agency creates the trip for its clients */
  agency?: TripAgency;
  /** The id the billing function reserved (claimTrip); a new one when missing */
  id?: string;
  /** The plan the billing function gave this trip; missing when paid plans are off */
  plan?: TripPlan;
  /** Pro trips: when the creator's Pro runs out (from the billing function) */
  proUntil?: number;
  /** The terms it's made under, and whether it has a Big Group Pass (from the billing function) */
  terms?: number;
  big?: boolean;
}

/** What the server said to one more photo: taken, no room for it (or no access), or no answer. */
export type ShareAnswer = "ok" | "full" | "later";

/** Files on this phone that the group doesn't have yet. `held`: how many of them wait for Wi-Fi. */
export interface PendingFiles {
  count: number;
  held: number;
}

export type TripPatch = Partial<Pick<Trip, "name" | "startDate" | "days" | "members" | "theme" | "joinPolicy" | "lookers" | "badge" | "planLanguage" | "destinations" | "lastShift" | "agency" | "updates" | "rollCall" | "groups" | "stays" | "contacts" | "info" | "pay" | "people" | "meetingPoints">>;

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
  /**
   * Saves a change to the trip. `base` is the trip the change was made from (default: as last shown):
   * only the difference is saved, so other people's edits made meanwhile stay.
   */
  updateTrip(tripId: string, patch: TripPatch, base?: Trip): Promise<void>;
  /** Whether a change this person made to the trip is still only on this phone: no signal, or a slow one. */
  unsent(tripId: string): boolean;
  /** Asks the server whether this person can still open a trip (null: it gave no answer), with the trip's name if known */
  lookUp(tripId: string): Promise<{ name?: string; gone: boolean | null }>;
  deleteTrip(tripId: string): Promise<void>;
  /**
   * The trip as it is saved now, when nothing was ever added to it (photo, expense, document, booking, to-do);
   * null when something was. Asks the server, never the phone's copy, and throws when it can't be reached.
   */
  tripIfBare(tripId: string): Promise<Trip | null>;

  findTripByCode(code: string): Promise<Trip | null>;
  /**
   * Join an open trip. claimMemberId: an unjoined traveler slot to take over,
   * null to match a slot by name or join as a new member.
   * Throws for approval-only trips — use requestToJoin.
   */
  joinTrip(tripId: string, user: AppUser, claimMemberId: string | null): Promise<void>;
  /** A traveller's answers after an agency trip: only they and the people who run it can read them. */
  saveFeedback(tripId: string, userId: UserId, memberId: string, value: TripFeedback): Promise<void>;
  leaveTrip(tripId: string, user: AppUser): Promise<void>;
  /** Admin only: a new invite code; links with the old one stop working. Returns the new code. */
  resetInviteCode(tripId: string): Promise<string>;
  /** Admin only, on a friends' trip: someone who has joined runs it from now on. The old organiser stays on it, and can then leave. */
  handOverTrip(tripId: string, userId: UserId): Promise<void>;
  /** Admin only: takes away someone's access. Their name stays on old expenses and photos. */
  removeMember(tripId: string, userId: UserId): Promise<void>;

  /** Ask to join an approval-only trip. The requester can see only the trip's name, dates and admin. */
  requestToJoin(tripId: string, user: AppUser): Promise<void>;
  /** Owner approves: the requester becomes a member (claiming a same-name traveler slot if one is free). */
  approveJoinRequest(tripId: string, userId: UserId): Promise<void>;
  /** Owner declines, or the requester withdraws. */
  removeJoinRequest(tripId: string, userId: UserId): Promise<void>;
  /** Trips where userId has a pending request (for "Waiting for approval" cards). */
  listenMyJoinRequests(userId: UserId, cb: (trips: Trip[]) => void): Unsubscribe;

  /** Push a changed display name / UPI ID to the user's member records in all their trips. */
  syncMemberProfile(user: AppUser): Promise<void>;

  listen<K extends CollectionName>(tripId: string, name: K, cb: (items: CollectionMap[K][]) => void): Unsubscribe;
  add<K extends CollectionName>(tripId: string, name: K, item: CollectionMap[K]): Promise<void>;
  update<K extends CollectionName>(tripId: string, name: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void>;
  remove<K extends CollectionName>(tripId: string, name: K, id: string): Promise<void>;
  /**
   * One person's like on a photo, added or taken away on its own. Writing the whole list of likers back
   * lost a like whenever two people tapped at the same moment: the second write was made from a stale list.
   */
  setLike(tripId: string, photoId: string, userId: string, on: boolean): Promise<void>;
  /** One person's own tick on a checklist line of an agency trip (lib/checklist.ts), written on its own like a like. */
  setTick(tripId: string, itemId: string, userId: string, on: boolean): Promise<void>;

  /**
   * Saves a photo / file. opts.private: a private vault file (only its owner may read it).
   * opts.ticket: a ticket for one traveller (only they and whoever runs the trip may read it).
   */
  putBlob(key: string, blob: Blob, opts?: { private?: boolean; ticket?: boolean; phoneOnly?: boolean }): Promise<void>;
  /** opts.once: don't keep a copy on this phone (a photo's original, on its way to the gallery). opts.here: only if it is on this phone */
  getBlob(key: string, opts?: { once?: boolean; here?: boolean }): Promise<Blob | undefined>;
  /** Uploads a file kept with `phoneOnly`. `big`: waits for Wi-Fi, and leaves this phone once it's up. */
  sendBlob(key: string, opts?: { big?: boolean }): void;
  /** Sends the files waiting for Wi-Fi now, on mobile data. */
  sendHeld(): void;
  deleteBlob(key: string): Promise<void>;
  /** Files saved on this phone that haven't reached the cloud yet (always 0 without cloud sync). `photosOf`: only that trip's photos, each counted once. */
  onPendingUploads(cb: (pending: PendingFiles) => void, photosOf?: string): Unsubscribe;
  /**
   * Has everything saved on this phone reached the server? Asked before signing out, when the phone's copy
   * is cleared: false while a photo, a file or an edit is still waiting to go up (anyone's, on a shared phone).
   */
  allSaved(timeoutMs?: number): Promise<boolean>;
  /** Adds a photo's record, and says what the server answered. */
  sharePhoto(photo: Photo): Promise<ShareAnswer>;
  /** Counts downloads of originals, which cost money, for the trip. */
  countDownload(tripId: string, photos: number, bytes: number): Promise<void>;
}

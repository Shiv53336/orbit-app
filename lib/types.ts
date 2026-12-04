/**
 * Orbit domain model.
 *
 * Shapes are Firestore-ready:
 *   users/{userId}
 *   trips/{tripId}                      -> Trip   (query: memberUserIds array-contains uid)
 *   trips/{tripId}/photos/{photoId}     -> Photo  (bytes in Storage at blobKey / thumbKey)
 *   trips/{tripId}/expenses/{id}        -> Expense
 *   trips/{tripId}/payments/{id}        -> Payment
 *   trips/{tripId}/docs/{id}            -> TripDoc (file bytes in Storage at file.blobKey;
 *                                          private docs: users/{uid}/tripDocs/{id} in the Firebase phase)
 *   trips/{tripId}/bookings/{id}        -> Booking   (Prep: advance bookings)
 *   trips/{tripId}/checklist/{id}       -> ChecklistItem
 *   inviteCodes/{code}                  -> { tripId }  (uniqueness + lookup)
 *   (Firebase phase: Trip.joinRequests becomes trips/{tripId}/joinRequests/{uid})
 */

export type UserId = string;

export interface AppUser {
  id: UserId;
  name: string;
  email: string | null;
  createdAt: number;
  /** UPI VPA for 1-tap settle-ups, e.g. shiv@okhdfcbank */
  upiId?: string | null;
  /** Set once the first-time "Confirm your trip profile" step is done */
  profileCompletedAt?: number | null;
}

export const MEMBER_COLORS = ["indigo", "violet", "sky", "rose", "amber", "emerald", "pink", "teal"] as const;
export type MemberColor = (typeof MEMBER_COLORS)[number];

export interface Member {
  id: string;
  name: string;
  color: MemberColor;
  /** null = a traveler added by name who hasn't joined with the invite code yet */
  userId: UserId | null;
  role: "owner" | "member";
  /** Copied from the user's profile so others can pay them via UPI */
  upiId?: string | null;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** Rule-chip colours on the itinerary (gate timings, dress code, tickets…) */
export const CHIP_TONES = ["indigo", "amber", "rose", "emerald", "slate"] as const;
export type ChipTone = (typeof CHIP_TONES)[number];

export interface StopChip {
  text: string;
  tone: ChipTone;
}

/** Drive to the next stop, typed in by the group (beats the straight-line estimate). */
export interface Leg {
  km: number;
  minutes: number;
  /** The stop it was measured to — inserting a stop in between makes it stale, so it's ignored */
  toStopId?: string;
}

export interface Stop {
  id: string;
  /** 24h "HH:mm" */
  time: string;
  place: string;
  note: string;
  /** v1 only: the linked ticket. Since v2 the link lives on TripDoc.stopId (one stop, many docs). */
  docId?: string | null;
  chips?: StopChip[];
  /** "HH:mm" the gate / temple / ferry closes — drives the "Running late?" cutoff guard */
  closesAt?: string | null;
  /** Ticked off on the timeline */
  done?: boolean;
  coords?: LatLng | null;
  /** Drive from this stop to the next one on the same day */
  legOverride?: Leg | null;
  /** Road route to the next stop (fetched from the router); stale once either stop moves */
  road?: RoadLeg | null;
}

export interface RoadLeg {
  /** Next stop id + both stops' coordinates (see roadKey) */
  key: string;
  km: number;
  minutes: number;
  /** The drive as an encoded polyline (precision 5) */
  line: string;
}

export interface Day {
  /** The day's route, e.g. "Hyderabad → Srisailam → Mahanandi" */
  title: string;
  stops: Stop[];
  /** Where the group sleeps that night */
  stay?: string;
}

export const TRIP_THEMES = ["orbit", "sunset", "forest", "ocean", "blossom"] as const;
export type TripTheme = (typeof TRIP_THEMES)[number];

export const BADGE_ICONS = ["temple", "car", "mountain", "waves", "plane", "compass", "tent", "camera"] as const;
export type BadgeIcon = (typeof BADGE_ICONS)[number];
export const BADGE_COLORS = ["amber", "indigo", "emerald", "rose", "sky", "violet"] as const;
export type BadgeColor = (typeof BADGE_COLORS)[number];

/** The 48×48 tile on the hub: a vector icon on a colour, or a 256×256 cover photo (blob). */
export type TripBadge = { kind: "icon"; icon: BadgeIcon; color: BadgeColor } | { kind: "photo"; blobKey: string; bytes: number };

/** open: the invite code lets anyone in. approval: the owner approves each request. */
export type JoinPolicy = "open" | "approval";

export interface JoinRequest {
  userId: UserId;
  name: string;
  email: string | null;
  upiId?: string | null;
  requestedAt: number;
}

export interface Trip {
  id: string;
  name: string;
  /** Invite code, e.g. ORB-HIM42 */
  code: string;
  /** Local calendar date "YYYY-MM-DD" of Day 1 */
  startDate: string;
  /** days[0] is Day 1. Dates are derived from startDate. */
  days: Day[];
  theme: TripTheme;
  /** Missing on v1 trips; derived from the theme until someone picks one */
  badge?: TripBadge;
  ownerId: UserId;
  /** Denormalised for "my trips" queries and security rules */
  memberUserIds: UserId[];
  members: Member[];
  /** Defaults to "open" when missing (trips created before approvals existed) */
  joinPolicy?: JoinPolicy;
  /** Pending requests for approval-only trips */
  joinRequests?: JoinRequest[];
  createdAt: number;
  updatedAt: number;
}

export interface Photo {
  id: string;
  tripId: string;
  /** 1-based day, or null when it needs manual tagging */
  day: number | null;
  /** The itinerary stop it was taken at (EXIF GPS / time), when known */
  stopId?: string | null;
  uploaderMemberId: string;
  /** EXIF DateTimeOriginal in ms, null when the file had none */
  takenAt: number | null;
  /** EXIF GPS, when the camera recorded it */
  gps?: LatLng | null;
  caption?: string;
  /** Users who hearted it — favourites are per person */
  favBy?: UserId[];
  uploadedAt: number;
  fileName: string;
  originalBytes: number;
  storedBytes: number;
  width: number;
  height: number;
  compressed: boolean;
  blobKey: string;
  thumbKey: string;
}

export const EXPENSE_CATEGORIES = ["Fuel & FASTag", "Stay", "Food", "Tickets", "Car/Parking", "Misc"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** equal: split evenly • exact: typed amounts • shares: weighted (a couple = 2 shares) */
export type SplitMode = "equal" | "exact" | "shares";

/** Currencies an expense can be logged in. Balances are kept per currency — no conversion. */
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "THB", "SGD", "MYR", "LKR", "NPR", "AUD", "JPY"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  /** Integer hundredths of `currency` (paise for INR) — never floats for money */
  amountPaise: number;
  /** Missing = INR (everything logged before currencies existed) */
  currency?: CurrencyCode;
  category: ExpenseCategory;
  paidBy: string;
  /** Member ids sharing this expense equally */
  splitAmong: string[];
  /** Missing = equal */
  splitMode?: SplitMode;
  /** Exact split: member id -> paise. Sums to amountPaise. */
  exactShares?: Record<string, number> | null;
  /** Shares split: member id -> whole number of shares (0 / missing = not in it) */
  shareUnits?: Record<string, number> | null;
  day: number | null;
  stopId?: string | null;
  /** Compressed receipt photo */
  receipt?: DocFile | null;
  createdAt: number;
  createdBy: UserId;
}

/** A recorded settle-up: `from` paid `to` */
export interface Payment {
  id: string;
  tripId: string;
  from: string;
  to: string;
  amountPaise: number;
  /** Missing = INR */
  currency?: CurrencyCode;
  createdAt: number;
  createdBy: UserId;
}

/** v1 document types (kept for migrating old data) */
export const DOC_TYPES = ["Ticket", "Hotel", "Permit / ID", "Insurance", "Other"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const VAULT_CATEGORIES = ["Tickets & Darshan", "Hotels & Stays", "Car & Road", "Itinerary & Plans", "Personal IDs"] as const;
export type VaultCategory = (typeof VAULT_CATEGORIES)[number];

/** shared: the whole orbit sees it. private: only the person who added it. */
export type DocVisibility = "shared" | "private";

export interface DocFile {
  blobKey: string;
  name: string;
  mime: string;
  bytes: number;
}

export interface TripDoc {
  id: string;
  tripId: string;
  title: string;
  category: VaultCategory;
  /** v1 only */
  type?: DocType;
  /** Linked itinerary stop (two-way: the stop shows its tickets) */
  stopId: string | null;
  /** Day of the linked stop (kept in step with stopId; set alone for v1 docs) */
  day: number | null;
  /** Booking ref / PNR */
  code: string;
  details: string;
  file: DocFile | null;
  visibility: DocVisibility;
  createdAt: number;
  createdBy: UserId;
}

export const BOOKING_TAGS = ["Urgent", "Book Early", "Optional"] as const;
export type BookingTag = (typeof BOOKING_TAGS)[number];

/** Prep → Advance Bookings. A booking without a doc shows in the Vault's "Needs Ticket Linked". */
export interface Booking {
  id: string;
  tripId: string;
  title: string;
  tag: BookingTag;
  category: VaultCategory;
  stopId: string | null;
  booked: boolean;
  docId: string | null;
  createdAt: number;
  createdBy: UserId;
}

/** Prep → Checklists (Documents, Dress Code, Car & Road Prep…) */
export interface ChecklistItem {
  id: string;
  tripId: string;
  group: string;
  text: string;
  done: boolean;
  createdAt: number;
  createdBy: UserId;
}

/** Group polls (Polls tab) */
export const POLL_CATEGORIES = ["Stay", "Food", "Timing", "Activity", "Other"] as const;
export type PollCategory = (typeof POLL_CATEGORIES)[number];

export interface PollOption {
  id: string;
  text: string;
  /** Price or a short reason, e.g. "₹3,800/room • Free breakfast" */
  note?: string;
}

/**
 * What Lock Decision changed in the schedule, so Reopen can put it back:
 * a day's stay, a stop's time, or a stop it added.
 */
export type PollPin =
  | { kind: "stay"; day: number; prev: string | null; value: string }
  | { kind: "time"; stopId: string; prev: string; value: string }
  | { kind: "stop"; day: number; stopId: string };

export interface PollDecision {
  optionId: string;
  at: number;
  by: UserId;
  pin: PollPin | null;
}

export interface Poll {
  id: string;
  tripId: string;
  question: string;
  category: PollCategory;
  /** Linked stop (and its day), or just a day, or neither */
  stopId: string | null;
  day: number | null;
  multi: boolean;
  options: PollOption[];
  /** member id -> the option ids they picked (one for single-choice) */
  votes: Record<string, string[]>;
  /** Voting stops after this (ms); the admin can still lock */
  closesAt: number | null;
  /** Set by the admin's Lock Decision; null while voting */
  decision: PollDecision | null;
  createdAt: number;
  createdBy: UserId;
}

/** Short comments under a poll; frozen once it's decided */
export interface PollNote {
  id: string;
  tripId: string;
  pollId: string;
  memberId: string;
  text: string;
  createdAt: number;
  createdBy: UserId;
}

/** Shared wishlist (Polls tab → Ideas): places the group might add to the plan */
export const IDEA_CATEGORIES = ["Stay", "Food", "Sightseeing", "Stop"] as const;
export type IdeaCategory = (typeof IDEA_CATEGORIES)[number];

/** What Promote to Day did: set that day's stay, or added a stop (same shape as a poll's pin). */
export type IdeaPin = Extract<PollPin, { kind: "stay" | "stop" }>;

export interface Idea {
  id: string;
  tripId: string;
  title: string;
  category: IdeaCategory;
  /** Google Maps / Instagram / YouTube / any link, or null */
  link: string | null;
  /** Member who suggested it */
  memberId: string;
  /** Member ids who upvoted */
  votes: string[];
  /** Set by Promote to Day; the card checks the schedule still shows it */
  promoted: IdeaPin | null;
  /** The poll Make Poll turned it into */
  pollId: string | null;
  createdAt: number;
  createdBy: UserId;
}

export interface CollectionMap {
  photos: Photo;
  expenses: Expense;
  payments: Payment;
  docs: TripDoc;
  bookings: Booking;
  checklist: ChecklistItem;
  polls: Poll;
  pollNotes: PollNote;
  ideas: Idea;
}
export type CollectionName = keyof CollectionMap;
export const COLLECTIONS: CollectionName[] = ["photos", "expenses", "payments", "docs", "bookings", "checklist", "polls", "pollNotes", "ideas"];

export type TabKey = "itinerary" | "photos" | "polls" | "expenses" | "vault";

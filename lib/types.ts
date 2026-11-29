/**
 * Orbit domain model.
 *
 * Shapes are Firestore-ready:
 *   users/{userId}
 *   trips/{tripId}                      -> Trip   (query: memberUserIds array-contains uid)
 *   trips/{tripId}/photos/{photoId}     -> Photo  (bytes in Storage at blobKey / thumbKey)
 *   trips/{tripId}/expenses/{id}        -> Expense
 *   trips/{tripId}/payments/{id}        -> Payment
 *   trips/{tripId}/docs/{id}            -> TripDoc (file bytes in Storage at file.blobKey)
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

export interface Stop {
  id: string;
  /** 24h "HH:mm" */
  time: string;
  place: string;
  note: string;
  docId: string | null;
}

export interface Day {
  title: string;
  stops: Stop[];
}

export const TRIP_THEMES = ["orbit", "sunset", "forest", "ocean", "blossom"] as const;
export type TripTheme = (typeof TRIP_THEMES)[number];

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
  uploaderMemberId: string;
  /** EXIF DateTimeOriginal in ms, null when the file had none */
  takenAt: number | null;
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

export const EXPENSE_CATEGORIES = ["Food", "Stay", "Transport", "Activities", "Shopping", "Other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  /** Integer paise — never floats for money */
  amountPaise: number;
  category: ExpenseCategory;
  paidBy: string;
  /** Member ids sharing this expense equally */
  splitAmong: string[];
  day: number | null;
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
  createdAt: number;
  createdBy: UserId;
}

export const DOC_TYPES = ["Ticket", "Hotel", "Permit / ID", "Insurance", "Other"] as const;
export type DocType = (typeof DOC_TYPES)[number];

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
  type: DocType;
  day: number | null;
  code: string;
  details: string;
  file: DocFile | null;
  createdAt: number;
  createdBy: UserId;
}

export interface CollectionMap {
  photos: Photo;
  expenses: Expense;
  payments: Payment;
  docs: TripDoc;
}
export type CollectionName = keyof CollectionMap;
export const COLLECTIONS: CollectionName[] = ["photos", "expenses", "payments", "docs"];

export type TabKey = "dashboard" | "photos" | "expenses" | "vault";

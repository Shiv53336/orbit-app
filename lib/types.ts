import type { TripPlan } from "./plans";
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
  /** UPI VPA for 1-tap settle-ups, e.g. yourname@upi */
  upiId?: string | null;
  /** Set once the first-time "Confirm your trip profile" step is done */
  profileCompletedAt?: number | null;
  /**
   * New on this phone, and not known yet whether the account already has a profile: "checking" while the server
   * is asked, "failed" when it couldn't be reached. Gone once there is an answer. Never saved.
   */
  profileCheck?: "checking" | "failed";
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
  /** When they joined with the invite code. Missing for whoever made the trip, for names without an account, and before Jan 2027. */
  joinedAt?: number;
  /** Ids this person had on the list before the organiser linked the name to their account: forms signed for the name are theirs */
  was?: string[];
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
  /** Left out today, and kept in the day so it can be put back. Saved with `done` (lib/skipped.ts). */
  skipped?: boolean;
  coords?: LatLng | null;
  /**
   * The map search for a stop the import saved without a pin: it was not found in time, or the plan was
   * imported offline. Orbit searches again when the trip is open and online (lib/import/latePins.ts) and
   * drops this once the stop has a pin, the search found nothing, or someone renamed the stop.
   */
  pinQuery?: string;
  /**
   * The pin was put there by the search, for the stop called `for`: under another name it is another place's pin, and
   * goes (lib/merge.ts). `in`: only this town was found, so the pin stands on the town, for somebody to put right.
   * Gone once a person places or renames the stop.
   */
  pin?: { for: string; in?: string };
  /** Drive from this stop to the next one on the same day */
  legOverride?: Leg | null;
  /**
   * A drive that the imported plan gives as one, with stops on the way: "Hyderabad to Srisailam, 210 km" with a
   * checkpost between. It counts once for the day (lib/geo.ts) while the stop it ends at comes after this one.
   */
  drive?: { km: number; minutes: number; to: string; toStopId: string } | null;
  /** The plan's own words for when, where it gives no clock time ("Morning (slot)"): `time` is a guess then */
  said?: string;
  /** Road route to the next stop (fetched from the router); stale once either stop moves */
  road?: RoadLeg | null;
  /**
   * The organiser's own time for getting to the next stop ("6 h" for a trek day). It beats every
   * time Orbit works out, and totals use it (lib/routing). Ignored once another stop comes in between.
   */
  legTime?: { minutes: number; toStopId?: string } | null;
  /** Minutes the group spends here, when the organiser said so. Used by the day's timing check (lib/routing/timing.ts). */
  stayMin?: number | null;
  /** The time cannot move (a booked lunch, a train): a suggested new order keeps this stop where it is. */
  fixedTime?: boolean;
  /**
   * Set by the import on a flight, train or boat leg, once its pin and its neighbours' are known: the stop is
   * the leg itself, and `at` says which end of it the pin stands on. "from": the place it leaves from
   * ("IndiGo 6E-412 Pune → Varanasi" at Pune airport, so Navigate goes to the right airport); the way on
   * from this stop is the leg. "to": where it arrives; the way to this stop is the leg. See lib/travel.ts legWay.
   */
  leg?: { mode: "flight" | "train" | "boat"; at: "from" | "to" };
  /**
   * English copy of place / note for a plan imported in another language
   * (see Trip.planLanguage). Dropped when someone edits the stop.
   */
  placeEn?: string;
  noteEn?: string;
  /** Places near this stop that the leader added from their own knowledge (lib/nearby): "Clean toilets at the east gate, free" */
  near?: import("./nearby/types").OwnPlace[];
}

export interface RoadLeg {
  /** Next stop id + both stops' coordinates (see roadKey) */
  key: string;
  km: number;
  minutes: number;
  /** The drive as an encoded polyline (precision 5) */
  line: string;
  /** How the leg is travelled, when it is not a drive: a walk or a trek routed on foot (lib/routing). Missing = "drive". */
  kind?: "drive" | "walk" | "hike" | "cycle";
  /** The kind of route server that answered (lib/roads.ts ROUTER_KINDS). Missing = "osrm". */
  by?: string;
  /** Exact metres and seconds; km and minutes above stay rounded for older app versions */
  m?: number;
  s?: number;
  /** Metres climbed and descended, for a walk or trek when the server has height data */
  up?: number;
  down?: number;
  /** Heights along the way, as "metres along,metres high;…" (lib/routing/estimate.ts unpackProfile) */
  profile?: string;
}

export interface Day {
  /** The day's route, e.g. "Hyderabad → Srisailam → Mahanandi" */
  title: string;
  stops: Stop[];
  /** Where the group sleeps that night */
  stay?: string;
  /** English copy of title / stay for a plan imported in another language. Dropped on edit. */
  titleEn?: string;
  stayEn?: string;
  /** What the plan says of that night: which hotel, book ahead, parking */
  stayNote?: string;
  /** Warnings and advice for the whole day ("The forest road is closed at night"), one each */
  notes?: string[];
  /** What the plan says to do when the group leaves late */
  late?: string;
  /** The organiser's own recorded track for this day, as a light copy (lib/track): the line, its heights, km and climb */
  track?: import("./track/types").DayTrack;
}

export const TRIP_THEMES = ["orbit", "sunset", "forest", "ocean", "blossom"] as const;
export type TripTheme = (typeof TRIP_THEMES)[number];

export const BADGE_ICONS = ["temple", "car", "mountain", "waves", "plane", "compass", "tent", "camera"] as const;
export type BadgeIcon = (typeof BADGE_ICONS)[number];
export const BADGE_COLORS = ["amber", "indigo", "emerald", "rose", "sky", "violet"] as const;
export type BadgeColor = (typeof BADGE_COLORS)[number];

/** The 48×48 tile on the hub: a vector icon on a colour, or a 256×256 cover photo (blob). */
export type TripBadge =
  | { kind: "icon"; icon: BadgeIcon; color: BadgeColor }
  | {
      kind: "photo";
      blobKey: string;
      bytes: number;
      /** Only on covers saved before 2027 from a photo on Wikipedia: they are not shown any more, the drawing of the place is (components/paper ownCover) */
      credit?: { text: string; url: string };
    };

/** open: the invite code lets anyone in. approval: the owner approves each request. */
export type JoinPolicy = "open" | "approval";

export interface JoinRequest {
  userId: UserId;
  name: string;
  email: string | null;
  upiId?: string | null;
  requestedAt: number;
}

/** One place of a trip that goes to several (Mumbai on Days 1–2, Pune on Days 3–5). */
export interface Destination {
  id: string;
  name: string;
  /** Where Plan looks for places near it; null when the search found none */
  coords?: LatLng | null;
  /** 1-based and inclusive. The places of a trip cover its days in order, with no gaps. */
  fromDay: number;
  toDay: number;
}

/** The travel agency running a trip for its clients. Copied onto the trip so every traveller sees it. */
export interface TripAgency {
  /** The agency's account: this person gets the Manage tab */
  ownerId: UserId;
  name: string;
  city?: string;
  /** Travellers can call this from the trip */
  phone?: string;
  /** A small square logo as a data URL (about 5 KB); initials show without one */
  logo?: string | null;
  /** Tour leaders: travellers on this trip who also get the Manage tab */
  leaders?: UserId[];
  /**
   * Picked by the agency to lead this trip, but not a leader yet: they have not joined, or the agency has not
   * said "yes, that is them" to the account that did (lib/crew.ts). `id` is the person on the agency's own list
   * of leaders, `member` their row on this trip, `added` that the row was made for this, `uid` the account they
   * were confirmed with on another trip, `not` the accounts here the agency has said are someone else. It gives
   * no rights at all: it only keeps them out of the count of travellers who pay and are counted at roll call.
   */
  toLead?: { id: string; member: string; added?: boolean; uid?: UserId; not?: UserId[] }[];
  /** How many travellers the trip is sold for. Missing: the agency has not said. */
  seats?: number;
  /** What each traveller sends the agency before the trip. Missing: it follows from where the trip goes (lib/paperAsked.ts) */
  paper?: PaperAsked;
}

export type PaperAsked = "id" | "passport" | "consent";

/** The latest head count. `here` holds member ids, so it works for travellers who never joined the app. */
export interface RollCall {
  label: string;
  here: string[];
  at: number;
  by: UserId;
  /** When this head count began: what tells one count from the next (lib/groups/roll.ts). Missing on counts from older apps. */
  started?: number;
  /** Group id → who last counted that group, and when (a bus leader counting their own bus) */
  counted?: Record<string, { by: UserId; at: number }>;
  /** Not coming (resting at the hotel): neither here nor missing, for the rest of the day's counts. Member ids. */
  away?: string[];
  /** Member id → when someone last tapped that person. Two phones that say different things: the newest is right. */
  tapped?: Record<string, number>;
  /** When everyone was here and the group moved on. The next roll call then begins from nobody. */
  left?: number;
}

/**
 * A named part of a big group (lib/groups). bus: counted on its own at roll call, a traveller is on one bus.
 * family: people who share a room (a family, a couple, two friends), a traveller is in one. list: a list to pick
 * from when placing rooms (men, women).
 */
export interface SubGroup {
  id: string;
  name: string;
  kind: "bus" | "family" | "list";
  /** Who counts it: the agency or one of the trip's tour leaders */
  leader?: UserId | null;
  /** Member ids */
  members: string[];
}

export interface Room {
  id: string;
  /** Room number or name, as the hotel gives it */
  no: string;
  /** "Twin", "Triple", "Double": free text */
  kind: string;
  /** Member ids */
  members: string[];
}

/** One hotel stay with its rooming list */
export interface Stay {
  id: string;
  hotel: string;
  /** "2 nights", "Dec 18 – 20": free text */
  when: string;
  rooms: Room[];
}

/** Someone the leader may need to call: hotel desk, driver, guide. `urgent` ones sit in the emergency card. */
export interface TripContact {
  id: string;
  name: string;
  /** What they are, and a booking or vehicle number */
  note: string;
  phone: string;
  urgent?: boolean;
}

/** One "Good to know" section the agency writes for its travellers */
export interface InfoSection {
  id: string;
  title: string;
  text: string;
}

/** What each traveller pays and has paid. A record only: no money moves through Orbit. */
export interface TripPay {
  /** Price per person, in hundredths of `currency` */
  price: number;
  currency: CurrencyCode;
  /** YYYY-MM-DD: after this an unpaid traveller shows as overdue */
  due?: string | null;
  /** Member id → amount received so far */
  paid: Record<string, number>;
  /**
   * A payment plan (lib/pay): what is due before the balance, in order: a booking amount, or up to three
   * instalments. The balance is whatever is left of each person's price, due on `due`. Missing or empty:
   * the whole price is due on `due`, as it always was.
   */
  parts?: PayPart[];
  /** Member id → a price of their own (a child, a single room, a discount). null: back to the trip's price. */
  own?: Record<string, OwnPrice | null>;
  /** Record id → one payment that came in. With records, `paid` is kept as their sum for each person. */
  records?: Record<string, PayRecord>;
  /**
   * Member id → what `paid` was when it last matched their records. A tour leader's phone with an older version
   * adds to `paid` and knows no records: `paid` above this is money taken there, and counts (lib/pay/plan.ts).
   */
  tallied?: Record<string, number>;
  /** How travellers pay the organiser on this trip. Missing: the agency's usual way (lib/agency.ts Agency.how). */
  how?: PayHow | null;
}

/** One step of a payment plan that comes before the balance. */
export interface PayPart {
  /** In hundredths of the trip's currency */
  amount: number;
  /** YYYY-MM-DD */
  due?: string | null;
}

export interface OwnPrice {
  /** In hundredths of the trip's currency */
  price: number;
  /** "Child", "Single room": said beside the price */
  why?: string;
}

export const PAY_METHODS = ["cash", "bank", "upi", "card", "other"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

/** One payment the organiser received and wrote down. A record only: no money moves through Orbit. */
export interface PayRecord {
  id: string;
  memberId: string;
  /** In hundredths of the trip's currency */
  amount: number;
  /**
   * Money given back to the traveller (a cancellation, an overpayment), in hundredths. A refund is a record
   * of its own with `amount` 0: an app from before refunds reads it as a payment of nothing, never as money in.
   */
  refund?: number;
  /** YYYY-MM-DD the money came in. null: an amount written down before dates were kept. */
  date: string | null;
  method: PayMethod;
  /** Transfer or receipt number, as the organiser has it */
  ref?: string;
  note?: string;
  by?: UserId;
  at: number;
  /** Deleted. It stays in the list so every phone agrees it is gone, and so it can be brought back. */
  gone?: boolean;
}

/**
 * How travellers pay the organiser: all of it is the organiser's own. Orbit only puts it in the reminder;
 * the money goes straight from the traveller to the organiser.
 */
export interface PayHow {
  /** The organiser's own UPI ID: rupee reminders carry a pay link and QR with the exact amount */
  upi?: string;
  /** The web address of the organiser's own pay page (their bank's or card provider's) */
  link?: string;
  /** Bank details or anything else, as the organiser words it */
  bank?: string;
}

/** What the agency keeps about one traveller (lib/people.ts). The photo ID itself is never stored, only that it came. */
export interface TravellerRecord {
  phone: string;
  food: string;
  /** Name and number to call */
  emergency: string;
  idReceived: boolean;
}

export interface TripFeedback {
  /** 1 to 5 each; 0 = not answered */
  overall: number;
  stay: number;
  food: number;
  leader: number;
  text: string;
  at: number;
}

export const UPDATE_KINDS = ["time", "meeting", "late", "note"] as const;
export type UpdateKind = (typeof UPDATE_KINDS)[number];

/** A message from the agency to the group. The newest one shows at the top of the Plan. */
export interface TripUpdate {
  id: string;
  kind: UpdateKind;
  text: string;
  by: UserId;
  at: number;
}

/** One change someone made to the plan, for the others' Notifications (lib/planLog.ts) */
export interface PlanChange {
  id: string;
  by: UserId;
  at: number;
  /** many: more than a few stops in one save, `place` holds how many. dates: the trip's first day moved */
  what: "added" | "removed" | "moved" | "time" | "renamed" | "many" | "dates";
  /** The stop's id, "" for many and dates */
  stop: string;
  place: string;
  /** 1-based; 0 when it is about more than one day */
  day: number;
  /** The new time, "HH:mm" */
  time?: string;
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
  /**
   * Accounts the admin removed from the trip. The invite code alone no longer lets them back in: they can
   * ask, and the admin approves, as on an approval-only trip. Cleared for a person once they are approved.
   */
  removed?: UserId[];
  /** On a friends' trip, the people who may look at the plan and not change it. Kept by whoever runs the trip. Missing: everyone may change it. */
  lookers?: UserId[];
  /** Pending requests for approval-only trips */
  joinRequests?: JoinRequest[];
  /**
   * Paid plan (lib/plans.ts), set by the server: "free" (the creator's free trip), "pass" or "pro".
   * Missing on trips from before paid plans, which keep every feature.
   */
  plan?: TripPlan;
  /** A trip made with Pro has its paid features until then (the creator's Pro, kept up to date by the server) */
  proUntil?: number;
  /** Whose Pro it has, when that is not the organiser's. Set by the server. */
  proBy?: UserId | null;
  /** The terms it was made under (lib/plans.ts). Missing: made before photo and people limits, which it doesn't have. Set by the server. */
  terms?: number;
  /** Unlocked with a Big Group Pass: the bigger people limit (lib/plans.ts PEOPLE_LIMIT.big). Set by the server. */
  big?: boolean;
  /** Its photos stay online until then (ms), set by the server with the first photo. See photosKeptUntil() */
  keepUntil?: number;
  /** When the online photos were removed (functions/src/expiryOps.ts). What a phone had saved stays there. */
  photosGone?: number;
  /**
   * Language an imported plan is written in ("Marathi") when it isn't English.
   * Its days and stops then carry English copies, and Plan can switch between them.
   */
  planLanguage?: string;
  /** The last time someone shifted the rest of a day (Running late), so the others hear about it */
  lastShift?: {
    by: UserId;
    day: number;
    minutes: number;
    /** How late that day is by now, when it was moved more than once (lib/lateDay.ts) */
    total?: number;
    /** Stops left out to win time back */
    skipped?: number;
    stops: number;
    at: number;
  } | null;
  /** What people changed in the plan lately, oldest first (lib/planLog.ts) */
  planLog?: PlanChange[];
  /** Where the trip goes. One entry for a single place (trips made before Jan 2027 have none); its name finds the trip's picture. */
  destinations?: Destination[];
  /** Set on a trip an agency runs for its clients */
  agency?: TripAgency | null;
  /** Agency updates, newest first; only the latest few are kept */
  updates?: TripUpdate[];
  rollCall?: RollCall | null;
  /** Buses, families and lists the organiser split the travellers into. Missing: one group, as before. */
  groups?: SubGroup[];
  stays?: Stay[];
  contacts?: TripContact[];
  info?: InfoSection[];
  pay?: TripPay | null;
  /** Member id → the agency's own record. A traveller gets one line of it, their own: whether their paper came in (lib/agencyPrivate.ts) */
  people?: Record<string, TravellerRecord>;
  /** Member id → that traveller's answers after the trip */
  feedback?: Record<string, TripFeedback>;
  /** Where the group meets on a day, with a pin and the time the bus leaves (lib/location/meetingPoint.ts). Missing on trips without any. */
  meetingPoints?: MeetingPoint[];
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
  /** The uploader's account. Only they and whoever runs the trip may delete the photo (lib/whose.ts, security rules). Older photos have none. */
  uploaderUid?: UserId;
  /** EXIF DateTimeOriginal in ms, null when the file had none */
  takenAt: number | null;
  /** The clock where it was taken, "2026-12-28T05:34:10", as the camera wrote it. Photos from before this was kept have only takenAt (lib/photoDay.ts) */
  takenLocal?: string;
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
  /** The copy everyone browses. Photos from before originals were kept have only this one. */
  blobKey: string;
  thumbKey: string;
  /** The untouched original, fetched only when someone downloads it. It can reach the cloud later than the rest (Wi-Fi). */
  originalKey?: string;
  /** Over the size limit for originals: only the browsing copy is shared */
  originalTooBig?: boolean;
  /** 2: sent by an app that knows photo limits */
  v?: number;
  /** Not shared yet, only on this phone: no signal, or the trip has no room for more. Never stored on the server. */
  waiting?: "signal" | "photos" | "people";
  /** With `waiting`: whose it is, on a shared phone */
  by?: UserId;
}

/** An app from before Travel and Shopping shows those two as Misc (lib/migrate.ts) */
export const EXPENSE_CATEGORIES = ["Fuel & FASTag", "Stay", "Food", "Tickets", "Car/Parking", "Misc", "Travel", "Shopping"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** equal: split evenly • exact: typed amounts • shares: weighted (a couple = 2 shares) */
export type SplitMode = "equal" | "exact" | "shares";

/**
 * Currencies an expense can be logged in: every one in use. Balances are kept per currency — no conversion. The
 * pickers list them by name (lib/money.ts currencyChoices). Amounts are stored ×100, so for the few written with
 * three decimals (the Kuwaiti, Bahraini, Omani, Jordanian, Tunisian and Libyan ones) the last figure is rounded,
 * and the form says so.
 */
export const CURRENCIES = [
  "INR", "USD", "EUR", "GBP", "AED", "THB", "SGD", "MYR", "LKR", "NPR", "AUD", "JPY",
  "CAD", "NZD", "CHF", "CNY", "HKD", "TWD", "KRW", "IDR", "VND", "PHP", "KHR", "LAK",
  "MMK", "BDT", "PKR", "BTN", "MVR", "MUR", "SAR", "QAR", "ILS", "TRY", "EGP", "MAD",
  "ZAR", "KES", "TZS", "NGN", "GEL", "SEK", "NOK", "DKK", "ISK", "PLN", "CZK", "HUF",
  "RON", "BRL", "MXN", "ARS", "CLP", "COP", "PEN",
  "AFN", "ALL", "AMD", "AOA", "AWG", "AZN", "BAM", "BBD", "BHD", "BIF", "BMD", "BND",
  "BOB", "BSD", "BWP", "BYN", "BZD", "CDF", "CRC", "CUP", "CVE", "DJF", "DOP", "DZD",
  "ERN", "ETB", "FJD", "GHS", "GMD", "GNF", "GTQ", "GYD", "HNL", "HTG", "IQD", "IRR",
  "JMD", "JOD", "KGS", "KMF", "KWD", "KYD", "KZT", "LBP", "LRD", "LSL", "LYD", "MDL",
  "MGA", "MKD", "MNT", "MOP", "MRU", "MWK", "MZN", "NAD", "NIO", "OMR", "PAB", "PGK",
  "PYG", "RSD", "RUB", "RWF", "SBD", "SCR", "SDG", "SLE", "SOS", "SRD", "STN", "SYP",
  "SZL", "TJS", "TMT", "TND", "TOP", "TTD", "UAH", "UGX", "UYU", "UZS", "VES", "VUV",
  "WST", "XAF", "XCD", "XCG", "XOF", "XPF", "YER", "ZMW",
] as const;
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
  /** Their name when it was saved: who is owed the money can still be said if the name was taken off the list meanwhile */
  paidByName?: string;
  /** Saved while there was nobody else on the trip: once others join, Orbit asks whether to share it (expenses/SoloBills.tsx) */
  alone?: boolean;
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
  /** Who changed it, when, and what it said before: newest last, the last ten (lib/moneyTrace.ts) */
  edits?: ExpenseEdit[];
}

/** One change to an expense. Only what changed is kept, as it was before the change. */
export interface ExpenseEdit {
  at: number;
  by: UserId;
  amountPaise?: number;
  currency?: CurrencyCode;
  title?: string;
  paidBy?: string;
  /** Who shares it, or how, was changed */
  split?: boolean;
}

/**
 * An expense or settle-up that was removed (or put back with Undo). Written once and never changed, so the
 * group can see that money left the books and who took it out. trips/{tripId}/moneyLog.
 */
export interface MoneyLogEntry {
  id: string;
  tripId: string;
  at: number;
  by: UserId;
  kind: "expense_deleted" | "expense_restored" | "payment_deleted" | "payment_restored";
  /** The removed record's id: a later "restored" entry cancels the "deleted" one */
  itemId: string;
  /** The expense's title; empty for a settle-up, or "85 payments" for many taken back at once */
  title: string;
  amountPaise: number;
  currency?: CurrencyCode;
  /** Member ids: who paid (an expense), or from whom to whom (a settle-up) */
  from?: string;
  to?: string;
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

export const VAULT_CATEGORIES = ["Tickets & Darshan", "Hotels & Stays", "Car & Road", "Itinerary & Plans", "Personal IDs", "Other"] as const;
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
  /** The To-do booking this is a ticket for. A booking can have several tickets. */
  bookingId?: string | null;
  /** An agency ticket meant for one traveller: only they and the agency see it in the app */
  forMemberId?: string | null;
  /** That traveller's account, once they have joined: the security rules let only them (and the agency) read it */
  forUid?: UserId | null;
  createdAt: number;
  createdBy: UserId;
  /** What is printed on the ticket itself, each in its own place. Its time beats the time the plan gives its stop. */
  facts?: TicketFacts | null;
}

/** All of them as they are printed ("C4", "21 to 24"), apart from the time, which is "HH:mm" */
export interface TicketFacts {
  time?: string;
  coach?: string;
  seats?: string;
  gate?: string;
  room?: string;
  people?: string;
}

export const BOOKING_TAGS = ["Urgent", "Book Early", "Optional"] as const;
export type BookingTag = (typeof BOOKING_TAGS)[number];

/** Prep → Advance Bookings. A booking without a doc shows in the Vault's "Needs Ticket Linked". */
/** Where a booking stands: nothing done, some of it done (one ticket of four), or all done. */
export const BOOKING_STATUSES = ["open", "progress", "booked"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface Booking {
  id: string;
  tripId: string;
  title: string;
  tag: BookingTag;
  category: VaultCategory;
  stopId: string | null;
  /** True only when `status` is "booked"; kept so older app versions still read it */
  booked: boolean;
  /** Missing on bookings made before "In progress" existed: read it through bookingStatus() */
  status?: BookingStatus;
  /** The first ticket attached. Every ticket also points back through TripDoc.bookingId. */
  docId: string | null;
  createdAt: number;
  createdBy: UserId;
  /** The day it is for: the stop's day, or a whole day picked on its own. Kept when the stop is deleted. */
  day?: number | null;
  /** Who takes care of it: a member's id. Missing or null: anyone. */
  who?: string | null;
}

/** Prep → Checklists (Documents, Dress Code, Car & Road Prep…) */
export interface ChecklistItem {
  id: string;
  tripId: string;
  group: string;
  text: string;
  done: boolean;
  /** The stop this item is for ("Dhoti and kurta" for the darshan), when linked */
  stopId?: string | null;
  /** The day it is for: the linked stop's day, or a whole day picked on its own */
  day?: number | null;
  createdAt: number;
  createdBy: UserId;
  /** Marked urgent: it goes on a red card at the top until it is done */
  urgent?: boolean;
  /** Who takes care of it: a member's id. Missing or null: anyone. */
  who?: string | null;
  /**
   * On an agency trip each traveller ticks the list for themselves: the accounts that did. `done` is then the
   * agency's own tick. On any other trip the group shares `done`.
   */
  doneBy?: UserId[];
  /** On an agency trip, an item for the agency's own people: travellers don't see it */
  staff?: boolean;
}

export interface CollectionMap {
  photos: Photo;
  expenses: Expense;
  payments: Payment;
  docs: TripDoc;
  bookings: Booking;
  checklist: ChecklistItem;
  moneyLog: MoneyLogEntry;
}
export type CollectionName = keyof CollectionMap;
export const COLLECTIONS: CollectionName[] = ["photos", "expenses", "payments", "docs", "bookings", "checklist"];

export type TabKey = "manage" | "itinerary" | "todo" | "photos" | "expenses" | "vault";

/**
 * Where the group meets on a day: a pin, a name, when the bus leaves, and optionally a photo and a note.
 * Set by whoever runs the trip. Kept on the trip (Trip.meetingPoints); trips without any are unchanged.
 */
export interface MeetingPoint {
  id: string;
  /** 1-based trip day it is for */
  day: number;
  /** "Gate 2 parking" */
  name: string;
  coords: LatLng;
  /** "HH:mm" the bus leaves, by the trip's local time */
  leavesAt?: string | null;
  /** "Look for the navy bus with the gold stripe" */
  note?: string;
  /** A photo of the spot, stored like any other trip file */
  photo?: DocFile | null;
  by: UserId;
  at: number;
}

import { canManage } from "./agency";
import { same } from "./merge";
import type { TravellerRecord, Trip, TripFeedback, TripPay, UserId } from "./types";

/** What a traveller's own copy holds beside their payments: whether their photo ID came in, and that the trip has no price. */
export type OwnCopy = TripPay & { paperIn?: boolean; noPrice?: boolean };

/**
 * What only the people who run an agency trip may see: who has paid, and what each traveller answered.
 *
 *   trips/{tripId}/private/pay        TripPay, for the agency and its tour leaders
 *   trips/{tripId}/private/people     { people: member id → TravellerRecord }, for the same people
 *   trips/{tripId}/statements/{uid}   one traveller's own part of the payments: theirs to read, written by the people who run the trip
 *   trips/{tripId}/feedback/{uid}     one traveller's answers: theirs, and the people who run the trip
 *
 * Payments and answers used to sit on the trip record, which every traveller's phone downloads. Screens still read
 * `trip.pay` and `trip.feedback`: the repository puts back the parts this person may see.
 */
export interface AgencyPrivate {
  pay: TripPay | null;
  /** A traveller's own copy of the payments (lib/pay/copies.ts): what they are to pay and have paid, nobody else's */
  mine?: OwnCopy | null;
  people?: Record<string, TravellerRecord>;
  /** By document id: a user id, or "m-<member id>" for old answers from someone who has left */
  feedback: Record<string, TripFeedback>;
}

const LEFT = "m-";

/** The trip as this person should see it. Anything still on the trip record (older apps) is filtered the same way. */
export function withPrivate(trip: Trip, priv: AgencyPrivate | null, uid: UserId): Trip {
  if (!trip.agency) return trip;
  const { pay: oldPay, feedback: oldFeedback, people: oldPeople, ...rest } = trip;
  const runs = canManage(trip, uid) || trip.ownerId === uid;
  const meId = trip.members.find((m) => m.userId === uid)?.id;
  const feedback: Record<string, TripFeedback> = {};
  for (const [id, f] of Object.entries(oldFeedback ?? {})) if (runs || id === meId) feedback[id] = f;
  for (const [id, f] of Object.entries(priv?.feedback ?? {})) {
    const member = id.startsWith(LEFT) ? id.slice(LEFT.length) : trip.members.find((m) => m.userId === id)?.id;
    if (member && (runs || member === meId)) feedback[member] = f;
  }
  const { paperIn, noPrice, ...mine } = (priv?.mine ?? {}) as Partial<OwnCopy>;
  const pay = runs ? joinPay(oldPay, priv?.pay) : priv?.mine && !noPrice ? (mine as TripPay) : null;
  // A traveller knows of the agency's record only whether their own paper came in, never anyone else's
  const people = runs ? (priv?.people ?? oldPeople) : meId && paperIn !== undefined ? { [meId]: { phone: "", food: "", emergency: "", idReceived: paperIn } } : undefined;
  return { ...rest, ...(pay ? { pay } : {}), ...(people ? { people } : {}), ...(Object.keys(feedback).length ? { feedback } : {}) };
}

/** The private record wins; amounts only the old record has are kept. */
function joinPay(old: TripPay | null | undefined, now: TripPay | null | undefined): TripPay | null {
  if (!old || !now) return now ?? old ?? null;
  return { ...now, paid: { ...old.paid, ...now.paid } };
}

export interface MoveOut {
  pay: TripPay | null;
  /** Document id → answers that aren't in the private place yet */
  feedback: Record<string, TripFeedback>;
}

/** What still has to leave the trip record, or null when nothing does. */
export function moveOut(trip: Trip, priv: AgencyPrivate): MoveOut | null {
  if (!trip.agency || (!trip.pay && !trip.feedback)) return null;
  const feedback: Record<string, TripFeedback> = {};
  for (const [memberId, f] of Object.entries(trip.feedback ?? {})) {
    const id = trip.members.find((m) => m.id === memberId)?.userId ?? LEFT + memberId;
    if (!priv.feedback[id]) feedback[id] = f;
  }
  return { pay: trip.pay ? joinPay(trip.pay, priv.pay) : null, feedback };
}

/** The traveller records this person changed: two leaders filling in different people don't undo each other. */
export function peopleChange(before: Trip["people"], after: NonNullable<Trip["people"]>): NonNullable<Trip["people"]> {
  return Object.fromEntries(Object.entries(after).filter(([id, r]) => !same(before?.[id], r)));
}

/** Only what this person changed, to be merged into the record: two leaders recording payments don't undo each other. */
export function payChange(before: TripPay | null | undefined, after: TripPay): Partial<TripPay> {
  if (!before) return after;
  const out: Partial<TripPay> = {};
  if (before.price !== after.price) out.price = after.price;
  if (before.currency !== after.currency) out.currency = after.currency;
  if ((before.due ?? null) !== (after.due ?? null)) out.due = after.due ?? null;
  // The total and the records it matched go together, or another phone would read the gap between them as money
  const changed = Object.keys(after.paid).filter((id) => !same(before.paid[id], after.paid[id]) || !same(before.tallied?.[id], after.tallied?.[id]));
  if (changed.length) out.paid = Object.fromEntries(changed.map((id) => [id, after.paid[id]]));
  const tallied = changed.filter((id) => after.tallied?.[id] !== undefined);
  if (tallied.length) out.tallied = Object.fromEntries(tallied.map((id) => [id, after.tallied![id]]));
  // The plan is one value. Own prices and payment records go in one by one, like `paid`
  if (!same(before.parts ?? [], after.parts ?? [])) out.parts = after.parts ?? [];
  if (!same(before.how ?? null, after.how ?? null)) out.how = after.how ?? null;
  const own = Object.fromEntries(Object.entries(after.own ?? {}).filter(([id, v]) => !same(before.own?.[id] ?? null, v ?? null)));
  if (Object.keys(own).length) out.own = own;
  const records = Object.fromEntries(Object.entries(after.records ?? {}).filter(([id, v]) => !same(before.records?.[id], v)));
  if (Object.keys(records).length) out.records = records;
  return out;
}

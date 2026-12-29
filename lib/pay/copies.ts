/**
 * A traveller's own copy of the payments: their price, the plan's dates, what came in from them and how to pay.
 * Nobody else's.
 *
 * The whole record (trips/{tripId}/private/pay) is readable only by the people who run the trip. So that a
 * traveller can see where they stand, the phone of whoever runs the trip writes each joined traveller a copy
 * of their own part to trips/{tripId}/statements/{their user id}, which the security rules let only that
 * traveller (and the people who run the trip) read. Pure: the repository does the reading and writing.
 */
import { guests } from "../agency";
import type { OwnCopy } from "../agencyPrivate";
import { same } from "../merge";
import type { PayRecord, Trip, TripPay, UserId } from "../types";
import { ownOf, paidOf, priceOf, recordsOf } from "./plan";

/** The payments cut down to one traveller. The organiser's notes on a payment stay with the organiser. */
export function ownPay(pay: TripPay, memberId: string): TripPay {
  const own = ownOf(pay, memberId);
  const records: Record<string, PayRecord> = {};
  for (const r of recordsOf(pay, memberId)) records[r.id] = { id: r.id, memberId, amount: r.amount, ...(r.refund ? { refund: r.refund } : {}), date: r.date, method: r.method, ...(r.ref ? { ref: r.ref } : {}), at: r.at };
  const paid = paidOf(pay, memberId);
  return {
    price: priceOf(pay, memberId),
    currency: pay.currency,
    due: pay.due ?? null,
    paid: paid ? { [memberId]: paid } : {},
    ...(pay.parts?.length ? { parts: pay.parts } : {}),
    ...(own?.why ? { own: { [memberId]: own } } : {}),
    ...(Object.keys(records).length ? { records } : {}),
    ...(pay.how ? { how: pay.how } : {}),
  };
}

type Kept = Pick<Trip, "members" | "agency" | "ownerId" | "pay"> & { /** undefined: not here yet, so nothing is said about papers */ people?: Trip["people"] };

/**
 * User id → the copy that traveller should have. Only the paying travellers who have joined get one. It also says
 * whether the paper the agency waits for came in, once the agency keeps such a list: they are told to send it, or that
 * it arrived.
 */
export function ownCopies(trip: Kept): Record<UserId, OwnCopy> {
  const out: Record<UserId, OwnCopy> = {};
  const lists = !!trip.people && Object.keys(trip.people).length > 0;
  if (!trip.pay && !lists) return out;
  for (const m of guests(trip)) {
    if (!m.userId) continue;
    const base: OwnCopy = trip.pay ? ownPay(trip.pay, m.id) : { price: 0, currency: "INR", paid: {}, noPrice: true };
    out[m.userId] = lists ? { ...base, paperIn: !!trip.people![m.id]?.idReceived } : base;
  }
  return out;
}

/** What to write so the copies match the record: `set` the new and changed ones, `drop` those of people no longer on the list. */
export function copiesToSend(trip: Kept, existing: Record<UserId, OwnCopy | undefined>): { set: Record<UserId, OwnCopy>; drop: UserId[] } {
  const want = ownCopies(trip);
  const set: Record<UserId, OwnCopy> = {};
  for (const [uid, copy] of Object.entries(want)) if (!same(existing[uid], copy)) set[uid] = copy;
  return { set, drop: Object.keys(existing).filter((uid) => existing[uid] && !want[uid]) };
}

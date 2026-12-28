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

/** User id → the copy that traveller should have. Only the paying travellers who have joined get one. */
export function ownCopies(trip: Pick<Trip, "members" | "agency" | "ownerId" | "pay">): Record<UserId, TripPay> {
  const out: Record<UserId, TripPay> = {};
  if (!trip.pay) return out;
  for (const m of guests(trip)) if (m.userId) out[m.userId] = ownPay(trip.pay, m.id);
  return out;
}

/** What to write so the copies match the record: `set` the new and changed ones, `drop` those of people no longer on the list. */
export function copiesToSend(trip: Pick<Trip, "members" | "agency" | "ownerId" | "pay">, existing: Record<UserId, TripPay | undefined>): { set: Record<UserId, TripPay>; drop: UserId[] } {
  const want = ownCopies(trip);
  const set: Record<UserId, TripPay> = {};
  for (const [uid, copy] of Object.entries(want)) if (!same(existing[uid], copy)) set[uid] = copy;
  return { set, drop: Object.keys(existing).filter((uid) => existing[uid] && !want[uid]) };
}

import { bookingStatus } from "./bookings";
import { fmtTime, todayIndex } from "./dates";
import { knownTime, minutesTo, whenShort, type StopAt } from "./soon";
import type { Booking, ChecklistItem, Trip, VaultCategory } from "./types";

/** A booking marked Urgent that isn't booked yet: a red card on To-do, and the number on its tab. */
export function isUrgent(b: Pick<Booking, "tag" | "status" | "booked">): boolean {
  return b.tag === "Urgent" && bookingStatus(b) !== "booked";
}

/** How much of the to-do list is done, bookings and checklist items together. */
export function todoCount(bookings: Pick<Booking, "tag" | "status" | "booked">[], items: Pick<ChecklistItem, "done">[]) {
  const total = bookings.length + items.length;
  const done = bookings.filter((b) => bookingStatus(b) === "booked").length + items.filter((i) => i.done).length;
  return { total, done, left: total - done, urgent: bookings.filter(isUrgent).length };
}

/** How much is done, in percent, rounded. It says 100 only when everything is, and 0 only when nothing is. */
export function percentDone({ total, done }: { total: number; done: number }): number {
  if (!total || !done) return 0;
  return done >= total ? 100 : Math.min(99, Math.max(1, Math.round((done / total) * 100)));
}

/** "3 things left", "All set", "Nothing here yet". */
export function todoHeading({ total, left }: { total: number; left: number }): string {
  if (!total) return "Nothing here yet";
  return left ? `${left} ${left === 1 ? "thing" : "things"} left` : "All set";
}

export type PunchMark = "hole" | "open" | "urgent";

/**
 * The marks on the punch card: a hole for each finished task, then what is open, with the urgent ones last in red.
 * A very long list would fill the screen with marks, so past `max` the card has `max` marks and each stands for
 * several tasks. It never looks finished before everything is, and an urgent task always shows.
 */
export function punchMarks({ total, done, urgent }: { total: number; done: number; urgent: number }, max = 60): PunchMark[] {
  const n = Math.min(total, max);
  const share = (x: number) => (total <= max ? x : x ? Math.max(1, Math.floor((x / total) * max)) : 0);
  const red = share(urgent);
  const holes = done === total ? n : Math.min(share(done), n - Math.max(1, red));
  return Array.from({ length: n }, (_, i) => (i < holes ? "hole" : i >= n - red ? "urgent" : "open"));
}

/** The line over an urgent booking: when its stop is, while that is still ahead. */
export function neededBy(trip: Pick<Trip, "startDate" | "days">, at: StopAt | undefined, now: Date): string {
  if (!at || at.stop.done || minutesTo(trip, at, now) < 0) return "Urgent";
  if (at.day === todayIndex(trip, now)) {
    const time = knownTime(at.stop);
    return time ? `Needed by ${fmtTime(time)}` : "Needed today";
  }
  return `Needed by ${whenShort(trip, at, now)}`;
}

/** A first guess at the kind of booking from its words, so a quick add still lands in the right place in the Vault. It can be changed on the booking. */
export function guessCategory(text: string): VaultCategory {
  if (/\b(hotels?|stay|rooms?|resort|lodge|hostel|homestay|villa|guest ?house|airbnb|riad|ryokan)\b/i.test(text)) return "Hotels & Stays";
  if (/\b(cab|taxi|car|driver|rental|scooter|bike|transfer|pick ?up|parking|toll|permit)\b/i.test(text)) return "Car & Road";
  return "Tickets & Darshan";
}

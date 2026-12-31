import { bookingStatus } from "./bookings";
import { fmtTime, todayIndex } from "./dates";
import { besideMourning } from "./mourning";
import { stopKind } from "./silhouette";
import { knownTime, minutesTo, whenShort, type StopAt } from "./soon";
import type { Booking, ChecklistItem, Trip, VaultCategory } from "./types";

/** A booking marked Urgent that isn't booked yet: a red card on To-do, and the number on its tab. */
export function isUrgent(b: Pick<Booking, "tag" | "status" | "booked">): boolean {
  return b.tag === "Urgent" && bookingStatus(b) !== "booked";
}

/** Anything on a checklist can be urgent too, until it is ticked. */
export const isUrgentItem = (i: Pick<ChecklistItem, "done" | "urgent">): boolean => !!i.urgent && !i.done;

/** How much of the to-do list is done, bookings and checklist items together. */
export function todoCount(bookings: Pick<Booking, "tag" | "status" | "booked">[], items: Pick<ChecklistItem, "done" | "urgent">[]) {
  const total = bookings.length + items.length;
  const done = bookings.filter((b) => bookingStatus(b) === "booked").length + items.filter((i) => i.done).length;
  return { total, done, left: total - done, urgent: bookings.filter(isUrgent).length + items.filter(isUrgentItem).length };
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

/**
 * What stands beside the name of a group: how much of what is listed under it is done. `above`: how many of its tasks
 * are urgent. They have a red card over the lists and are not under the name, so they are not counted here, and
 * nothing is called done while one is open.
 */
export function groupCount(done: number, listed: number, above = 0): { text: string; all: boolean } {
  if (!listed) return { text: "", all: false };
  const all = done === listed && !above;
  return { text: all ? "All done" : `${done} of ${listed}`, all };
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

/** Words that would be taken for a hotel or a car: an escape room, a meeting room, a cable car, a car ferry */
const NOT_WHAT_IT_SAYS = /\b(?:escape|tea|tasting|meeting|conference|showroom|board|steam|engine|dining) rooms?\b|\b(?:cable|street|tram|sleeper|dining|chair) cars?\b|\bcar (?:ferry|ferries|train|museum|show)\b|\bpass(?:es)? for the car park\b/gi;
const STAY = /\b(?:hotels?|motels?|hostels?|stay|staying|rooms?|suites?|resorts?|lodges?|lodging|inn|homestays?|villas?|guest ?houses?|airbnb|vrbo|riads?|ryokans?|apartments?|apts?|flats?|condos?|studios?|cottages?|cabins?|chalets?|bungalows?|houseboats?|camp(?:site|ing)?|glamping|tents?|dorms?|dormitory|b ?& ?b|b and b|bnb|bed and breakfast|accommodation|dharam ?shalas?|farm ?stays?|pensions?|pousadas?|paradors?|agriturismo|check[- ]?in)\b/i;
const ROAD = /\b(?:cabs?|taxis?|cars?|drivers?|rentals?|scooters?|bikes?|motorbikes?|transfers?|pick[- ]?up|parking|tolls?|fastag|fuel|camper ?vans?|rv|tuk[- ]?tuk|auto rickshaw|chauffeur|car hire)\b/i;
const ENTRY = /\b(?:tickets?|pass(?:es)?|entry|entrance|darshan|trains?|flights?|bus|buses|ferry|ferries|boats?|cruises?|shows?|concerts?|museums?|metro|rail|permits?)\b/i;
const REST = /\b(?:insurance|insured|restaurants?|dinner|lunch|brunch|breakfast|table for|tours?|guides?|spa|massage|class(?:es)?|lessons?|workshop|sim(?: card)?|esim|visas?|vaccin\w*|photographer|pooja|puja)\b/i;

/** A first guess at the kind of booking from its words, so a quick add still lands in the right place in the Vault. It can be changed on the booking. */
export function guessCategory(text: string): VaultCategory {
  const t = (besideMourning(text) ?? text).replace(NOT_WHAT_IT_SAYS, " ");
  if (STAY.test(t)) return "Hotels & Stays";
  if (ROAD.test(t) && !/\btickets?\b/i.test(text)) return "Car & Road";
  if (REST.test(t) && !ENTRY.test(t)) return "Other";
  return "Tickets & Darshan";
}

/**
 * A name for a hotel booking nobody has named yet, from the stop picked for it: "Hotel in Nashik" for "Nashik,
 * check-in", "Hotel near Eiffel Tower", and the hotel's own name for a stop that has it. `whole` is the stop as the plan
 * has it, `place` its short name.
 */
export function hotelIn(place: string, whole = place): string {
  if (!place || /^(?:lunch|dinner|breakfast|tea|snacks?|rest|sleep|leave|reach|to|drive|return)\b/i.test(place)) return "Hotel stay";
  if (/\b(?:hotel|resort|inn|lodge|hostel|homestay|villa)\b/i.test(place)) return place;
  // A town is one word, or the plan checks in there
  return /check[- ]?in|\bstay\b/i.test(whole) || !/\s/.test(place) || ["own-stop", "city", "hotel", "street"].includes(stopKind({ name: place })) ? `Hotel in ${place}` : `Hotel near ${place}`;
}

/** The list for ordinary tasks ("Buy sunscreen"), which are neither a booking nor something to pack */
const PLAIN = "To do";
/** Lists most trips want, offered while the trip has few of its own */
const USUAL = ["Packing", "Documents"];

/** The lists a new line can go to: the one for ordinary tasks first, then the trip's own, then the usual ones it has nothing like. */
export function listChoices(lists: string[]): string[] {
  const own = lists.find((l) => /^to[\s-]?dos?$|^tasks$/i.test(l.trim()));
  // "Pack" and "Packing" are the same list to a person: only offer what the trip has nothing like
  const usual = lists.length < 3 ? USUAL.filter((u) => !lists.some((l) => l.toLowerCase().startsWith(u.toLowerCase().slice(0, 4)))) : [];
  return [own ?? PLAIN, ...lists.filter((l) => l !== own), ...usual];
}

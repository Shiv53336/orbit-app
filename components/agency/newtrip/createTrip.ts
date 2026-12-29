import { copyExtras, copyPlan, guests } from "@/lib/agency";
import { track } from "@/lib/analytics";
import { reserveTrip, tripMade } from "@/lib/billing";
import { daysFromPlan, type ReadStop } from "@/lib/clientTrip";
import { newId } from "@/lib/ids";
import type { ImportDraft } from "@/lib/import/draft";
import { EMPTY_RECORD, type PastedPerson } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { TripPatch } from "@/lib/repo/types";
import type { AppUser, CollectionMap, CollectionName, Trip, TripAgency, TripPay } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { cachedPlace, placeKey } from "@/lib/wikiPlaces";
import type { PlanSource } from "./readPlan";
import { canReadNow, keepForTrip, keepPdf, readWaiting } from "./waiting";

/** What the trip starts from. "later": an itinerary nothing could be read from yet; it waits with the trip (waiting.ts). */
export type NewPlan =
  | { src: "import"; label: string; draft: ImportDraft; stops: ReadStop[]; /** The PDF, to keep in the trip's Vault */ pdf: File | null }
  | { src: "copy"; trip: Trip }
  | { src: "blank"; days: number }
  | { src: "later"; source: PlanSource; days: number };

export interface NewClientTrip {
  name: string;
  startDate: string;
  plan: NewPlan;
  people: PastedPerson[];
  /** How many can come, when the agency has said */
  seats?: number | null;
  /** The price for the trip, with the payment plan a copy brought along; null: payments are not set up */
  pay: TripPay | null;
}

/** Reads a trip's list once (the lists are live subscriptions everywhere else). */
function readOnce<K extends CollectionName>(tripId: string, name: K): Promise<{ items: CollectionMap[K][]; late: boolean }> {
  return new Promise((resolve) => {
    let done = false;
    let off: (() => void) | undefined;
    const finish = (items: CollectionMap[K][], late = false) => {
      if (done) return;
      done = true;
      resolve({ items, late });
      // The first answer can arrive before listen() returns
      setTimeout(() => off?.(), 0);
    };
    off = repo().listen(tripId, name, (items) => finish(items));
    // A slow connection gets time, and a list that never came is said to be missing (`late`): after six
    // seconds it used to count as empty, and the copy went out without its bookings with no word of it
    setTimeout(() => finish([], true), 20_000);
  });
}

const lines = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The bookings to make and the checklists of the trip it was copied from, all open again. Returns what could not come along. */
async function copyLists(src: Trip, to: Trip, ids: Map<string, string>, user: AppUser): Promise<string[]> {
  const [b, c] = await Promise.all([readOnce(src.id, "bookings"), readOnce(src.id, "checklist")]);
  const notes: string[] = [];
  if (b.late || c.late) notes.push(`${b.late && c.late ? "The bookings and checklists" : b.late ? "The bookings" : "The checklists"} of ${src.name} could not be loaded, so they were not copied. Add them on the new trip.`);
  const now = Date.now();
  const stopOf = (id: string | null | undefined) => (id ? (ids.get(id) ?? null) : null);
  // One line that is refused doesn't hold back the others
  const refused = async (adds: Promise<unknown>[]) => (await Promise.allSettled(adds)).filter((r) => r.status === "rejected").length;
  const [noBooking, noLine] = await Promise.all([
    refused(b.items.map(async (x, i) => repo().add(to.id, "bookings", { ...x, id: newId(), tripId: to.id, stopId: stopOf(x.stopId), ...(x.day ? { day: x.day } : {}), who: null, booked: false, status: "open", docId: null, createdAt: now + i, createdBy: user.id }))),
    // What a traveller added for themselves stays with the old trip
    refused(c.items.filter((x) => !guests(src).some((m) => m.userId === x.createdBy)).map(async (x, i) => repo().add(to.id, "checklist", { ...x, id: newId(), tripId: to.id, stopId: stopOf(x.stopId), done: false, doneBy: [], who: null, createdAt: now + i, createdBy: user.id }))),
  ]);
  if (noBooking || noLine) {
    const what = [noBooking ? lines(noBooking, "booking") : "", noLine ? lines(noLine, "checklist line") : ""].filter(Boolean).join(" and ");
    notes.push(`${what} could not be copied from ${src.name}. Add ${noBooking + noLine === 1 ? "it" : "them"} on the new trip.`);
  }
  return notes;
}

/**
 * Makes the client trip: the plan first, then what only the agency keeps (price, phone numbers), then what a copy
 * or an itinerary brings along. Throws PaymentRequired after the agency's free client trip, or the reason the trip
 * could not be saved. Once the trip itself is saved nothing throws any more, so Create is never pressed twice for
 * one trip: a part that could not be saved is said in `notes`, for the finished ticket to show.
 */
export async function createClientTrip(user: AppUser, stamp: TripAgency, input: NewClientTrip): Promise<{ trip: Trip; notes: string[] }> {
  const { plan } = input;
  const slot = await reserveTrip(user.id, true);
  const name = input.name.trim();
  const base = { ...slot, name, startDate: input.startDate, travelerNames: input.people.map((p) => p.name), agency: input.seats ? { ...stamp, seats: input.seats } : stamp };
  const copied = plan.src === "copy" ? copyPlan(plan.trip.days) : null;
  let created: Trip;
  if (plan.src === "copy") {
    const from = plan.trip;
    created = await repo().createTrip({ ...base, dayCount: copied!.days.length, days: copied!.days, theme: from.theme, badge: from.badge?.kind === "icon" ? from.badge : undefined, destinations: from.destinations }, user);
  } else {
    // Days still to be read from an itinerary have no title yet: the usual "Arrival" would stay where the plan has none
    const days = plan.src === "import" ? daysFromPlan(plan.draft, plan.stops, input.startDate) : plan.src === "later" ? Array.from({ length: plan.days }, () => ({ title: "", stops: [] })) : undefined;
    created = await repo().createTrip({ ...base, dayCount: days?.length ?? (plan.src === "import" ? 1 : plan.days), ...(days ? { days } : {}), theme: "orbit", badge: { kind: "icon", icon: "compass", color: "indigo" } }, user);
  }
  tripMade(user.id, true);
  track("trip_created", { plan: slot.plan ?? "none", places: created.destinations?.length || 1, days: created.days.length, ...(plan.src === "import" ? { via: "import" } : {}) });

  const notes: string[] = [];
  /** A part that comes after the trip itself: when it can't be saved, `why` is said and the rest goes on */
  const part = async (save: () => Promise<unknown>, why: string) => {
    try {
      await save();
    } catch {
      notes.push(why);
    }
  };

  const language = plan.src === "copy" ? plan.trip.planLanguage : plan.src === "import" ? plan.draft.language : undefined;
  if (language) await part(() => repo().updateTrip(created.id, { planLanguage: language }, created), `The plan's language could not be saved, so the switch to English is missing on this trip.`);

  // The price plan, contacts, hotels and notes come along with a copy (lib/agency.ts copyExtras)
  const extras: TripPatch = plan.src === "copy" ? copyExtras(plan.trip, input.startDate) : {};
  delete extras.pay;
  if (input.pay) extras.pay = input.pay;
  const phones = new Map(input.people.filter((p) => p.phone).map((p) => [p.name.toLowerCase(), p.phone]));
  if (phones.size) extras.people = Object.fromEntries(created.members.flatMap((m) => (m.userId === null && phones.has(m.name.toLowerCase()) ? [[m.id, { ...EMPTY_RECORD, phone: phones.get(m.name.toLowerCase())! }]] : [])));
  if (Object.keys(extras).length) {
    const what = [extras.pay ? "The price" : "", phones.size ? "the phone numbers" : "", extras.contacts || extras.stays || extras.info ? "the contacts, hotels and notes" : ""].filter(Boolean);
    const text = what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what[what.length - 1]}` : what[0];
    await part(() => repo().updateTrip(created.id, extras, created), `${text[0].toUpperCase()}${text.slice(1)} could not be saved. Add them on the new trip.`);
  }

  if (plan.src === "copy") await part(async () => void notes.push(...(await copyLists(plan.trip, created, copied!.ids, user))), "The bookings and checklists could not be copied. Add them on the new trip.");
  if (plan.src === "import" && plan.pdf) await part(() => keepPdf(created, user, plan.pdf!, created.days.reduce((n, d) => n + d.stops.length, 0)), "The PDF could not be kept in the trip's Vault. Add it there again.");
  // The itinerary waits with its own trip, and is read into it at once when the AI can be reached
  if (plan.src === "later")
    await part(async () => {
      await keepForTrip(created.id, user.id, plan.source);
      if (canReadNow()) void readWaiting(created.id, user);
    }, "The itinerary could not be kept on this phone. Import it again on the trip's Plan.");
  // Named after a place: its empty plan opens with places to pick there
  if (plan.src === "blank" && cachedPlace(placeKey(created.name))) patchTripUI(created.id, { pickPlaces: true });
  return { trip: created, notes };
}

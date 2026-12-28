import { copyExtras, copyPlan } from "@/lib/agency";
import { track } from "@/lib/analytics";
import { reserveTrip, tripMade } from "@/lib/billing";
import { daysFromPlan, type ReadStop } from "@/lib/clientTrip";
import { newId } from "@/lib/ids";
import type { ImportDraft } from "@/lib/import/draft";
import { squareCover } from "@/lib/image";
import { EMPTY_RECORD, type PastedPerson } from "@/lib/people";
import { cachedPhoto, creditLine, photoKey } from "@/lib/placePhoto";
import { repo } from "@/lib/repo";
import type { TripPatch } from "@/lib/repo/types";
import { holdShared, type SharedIn } from "@/lib/shareIn";
import type { AppUser, CollectionMap, CollectionName, Trip, TripAgency, TripBadge, TripPay } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { toastError } from "../../ui/Toast";

/** What the trip starts from. "later": a file nothing could be read from yet; the trip's own import opens on it. */
export type NewPlan =
  | { src: "import"; label: string; draft: ImportDraft; stops: ReadStop[]; /** The PDF, to keep in the trip's Vault */ pdf: File | null }
  | { src: "copy"; trip: Trip }
  | { src: "blank"; days: number }
  | { src: "later"; label: string; shared: SharedIn; days: number };

export interface NewClientTrip {
  name: string;
  startDate: string;
  plan: NewPlan;
  people: PastedPerson[];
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

/** The trip's cover: the photo of the place it is named after, as a small square people see on the invite. Null when there is none in time. */
async function placeCover(name: string): Promise<TripBadge | null> {
  const photo = cachedPhoto(photoKey(name));
  if (!photo) return null;
  const make = async (): Promise<TripBadge | null> => {
    const res = await fetch(photo.thumb, { referrerPolicy: "no-referrer" });
    if (!res.ok) return null;
    const blob = await squareCover(await res.blob());
    const blobKey = `badge-${newId()}`;
    await repo().putBlob(blobKey, blob);
    return { kind: "photo", blobKey, bytes: blob.size, credit: { text: creditLine(photo), url: photo.source } };
  };
  return Promise.race([make().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
}

async function keepPdf(trip: Trip, user: AppUser, file: File, stops: number): Promise<void> {
  const id = newId();
  const blobKey = `doc-${trip.id}-${id}-${Date.now().toString(36)}`;
  await repo().putBlob(blobKey, file);
  await repo().add(trip.id, "docs", {
    id,
    tripId: trip.id,
    title: file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 60) || "Itinerary",
    category: "Itinerary & Plans",
    stopId: null,
    day: null,
    code: "",
    details: `Imported ${stops} stop${stops === 1 ? "" : "s"} into the itinerary`,
    file: { blobKey, name: file.name, mime: "application/pdf", bytes: file.size },
    visibility: "shared",
    createdAt: Date.now(),
    createdBy: user.id,
  });
}

/** The bookings to make and the checklists of the trip it was copied from, all open again. */
async function copyLists(src: Trip, to: Trip, ids: Map<string, string>, user: AppUser): Promise<void> {
  const [b, c] = await Promise.all([readOnce(src.id, "bookings"), readOnce(src.id, "checklist")]);
  if (b.late || c.late) toastError(`${b.late && c.late ? "The bookings and checklists" : b.late ? "The bookings" : "The checklists"} of ${src.name} could not be loaded, so they were not copied. Check your connection and add them on the new trip.`);
  const now = Date.now();
  await Promise.all([
    ...b.items.map((x, i) => repo().add(to.id, "bookings", { ...x, id: newId(), tripId: to.id, stopId: x.stopId ? (ids.get(x.stopId) ?? null) : null, booked: false, status: "open", docId: null, createdAt: now + i, createdBy: user.id })),
    ...c.items.map((x, i) => repo().add(to.id, "checklist", { ...x, id: newId(), tripId: to.id, stopId: x.stopId ? (ids.get(x.stopId) ?? null) : null, done: false, createdAt: now + i, createdBy: user.id })),
  ]);
}

/**
 * Makes the client trip: the plan first, then what only the agency keeps (price, phone numbers), then what a copy
 * or an itinerary brings along. Throws PaymentRequired after the agency's free client trip, before anything is
 * saved. Once the trip itself is saved, a part that could not be is said in a message and does not undo the trip.
 */
export async function createClientTrip(user: AppUser, stamp: TripAgency, input: NewClientTrip): Promise<Trip> {
  const { plan } = input;
  const slot = await reserveTrip(user.id, true);
  const name = input.name.trim();
  const base = { ...slot, name, startDate: input.startDate, travelerNames: input.people.map((p) => p.name), agency: stamp };
  const copied = plan.src === "copy" ? copyPlan(plan.trip.days) : null;
  let created: Trip;
  if (plan.src === "copy") {
    const from = plan.trip;
    created = await repo().createTrip({ ...base, dayCount: copied!.days.length, days: copied!.days, theme: from.theme, badge: from.badge?.kind === "icon" ? from.badge : ((await placeCover(name)) ?? undefined), destinations: from.destinations }, user);
  } else {
    const badge = (await placeCover(name)) ?? ({ kind: "icon", icon: "compass", color: "indigo" } as const);
    const days = plan.src === "import" ? daysFromPlan(plan.draft, plan.stops, input.startDate) : undefined;
    created = await repo().createTrip({ ...base, dayCount: days?.length ?? (plan.src === "import" ? 1 : plan.days), ...(days ? { days } : {}), theme: "orbit", badge }, user);
  }
  tripMade(user.id, true);
  track("trip_created", { plan: slot.plan ?? "none", places: created.destinations?.length || 1, days: created.days.length, ...(plan.src === "import" ? { via: "import" } : {}) });

  const language = plan.src === "copy" ? plan.trip.planLanguage : plan.src === "import" ? plan.draft.language : undefined;
  if (language) await repo().updateTrip(created.id, { planLanguage: language }, created).catch(() => undefined);

  // The price plan, contacts, hotels and notes come along with a copy (lib/agency.ts copyExtras)
  const extras: TripPatch = plan.src === "copy" ? copyExtras(plan.trip, input.startDate) : {};
  delete extras.pay;
  if (input.pay) extras.pay = input.pay;
  const phones = new Map(input.people.filter((p) => p.phone).map((p) => [p.name.toLowerCase(), p.phone]));
  if (phones.size) extras.people = Object.fromEntries(created.members.flatMap((m) => (m.userId === null && phones.has(m.name.toLowerCase()) ? [[m.id, { ...EMPTY_RECORD, phone: phones.get(m.name.toLowerCase())! }]] : [])));
  if (Object.keys(extras).length)
    await repo()
      .updateTrip(created.id, extras, created)
      .catch(() => toastError(plan.src === "copy" ? "The price, contacts and hotels could not be copied. Add them on the new trip." : "The price and phone numbers could not be saved. Add them on the new trip."));

  if (plan.src === "copy") await copyLists(plan.trip, created, copied!.ids, user);
  if (plan.src === "import" && plan.pdf) await keepPdf(created, user, plan.pdf, plan.stops.length).catch(() => toastError("The PDF could not be kept in the trip's Vault. Add it there again."));
  // The file waits for the trip's own import, which opens with its Plan
  if (plan.src === "later") {
    holdShared(plan.shared);
    patchTripUI(created.id, { importOpen: true });
  }
  // Named after a place: its empty plan opens with places to pick there
  if (plan.src === "blank" && cachedPhoto(photoKey(created.name))?.at) patchTripUI(created.id, { pickPlaces: true });
  return created;
}

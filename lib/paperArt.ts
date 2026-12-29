import { kindArt, ticketLook, type TicketKind } from "./groups/ticketSets";
import { kindFile, stopKind } from "./silhouette";
import { aroundOf } from "./stopArt";
import type { Booking, LatLng, Stop, Trip, TripDoc, VaultCategory } from "./types";

/** What a paper is for, by its look: the name of its colour (vault.css) and its drawing. An ID card has a sign and no drawing. */
export type PaperTone = TicketKind | "hotel" | "car" | "plan" | "id" | "other";
export interface PaperLook {
  tone: PaperTone;
  art: string | null;
}

/** The colours the Vault has: a church has the temple's, a fort the museum's. The drawing is the ticket's own. */
const TONE: Partial<Record<TicketKind, PaperTone>> = {
  taxi: "car", aarti: "show",
  church: "temple", mosque: "temple", shrine: "temple", pagoda: "temple", stupa: "temple",
  fort: "museum", castle: "museum", palace: "museum", park: "museum", tower: "museum", monument: "museum",
};
const LEG = { train: "train", flight: "flight", boat: "boat" } as const;
const looks = (kind: TicketKind): Look => ({ kind, art: kindArt(kind) });
type Look = ReturnType<typeof ticketLook>;

function ticketFor(doc: Pick<TripDoc, "title"> & Partial<Pick<TripDoc, "facts">>, stop: Stop | undefined, around?: LatLng | null): Look {
  // Its own name says the most: a train ticket can be for the temple it goes to, and "Special entry" is for what the stop says
  const own = ticketLook(doc.title, null, around);
  if (own.kind !== "ticket") return own;
  if (doc.facts?.coach) return looks("train");
  if (stop?.leg) return looks(LEG[stop.leg.mode]);
  return stop?.place ? ticketLook(stop.placeEn || stop.place, stop.coords, around) : own;
}

const FILED: Partial<Record<VaultCategory, PaperLook>> = {
  "Car & Road": { tone: "car", art: kindFile("car") },
  "Itinerary & Plans": { tone: "plan", art: kindFile("own-stop") },
  "Personal IDs": { tone: "id", art: null },
  // A bed, whatever stop it is linked to: a hotel booking for the day of a temple is still a hotel
  "Hotels & Stays": { tone: "hotel", art: kindFile("hotel") },
  Other: { tone: "other", art: "/art/m-form.jpg" },
};

export function paperLook(doc: Pick<TripDoc, "title" | "category"> & Partial<Pick<TripDoc, "facts">>, stop?: Stop, around?: LatLng | null): PaperLook {
  const filed = FILED[doc.category];
  if (filed) return filed;
  const { kind, art } = ticketFor(doc, stop, around);
  return { tone: TONE[kind] ?? (kind as PaperTone), art };
}

/** The drawing beside a booking: the same as its paper gets. A dinner or a tour, filed under Other, is drawn by its name. */
export function bookingArt(b: Pick<Booking, "title" | "category">, stop?: Stop, around?: LatLng | null): string {
  if (b.category === "Other") {
    const kind = stopKind({ name: b.title, around: stop?.coords ?? around });
    if (kind !== "own-stop") return kindFile(kind);
  }
  return paperLook(b, stop, around).art ?? "/art/m-id.jpg";
}

/** The same drawing where only the trip is at hand: one booking has one picture in Manage, To-do and Notifications. */
export function bookingPic(b: Pick<Booking, "title" | "category" | "stopId" | "day">, trip: Pick<Trip, "days" | "destinations">): string {
  const stop = b.stopId ? trip.days.flatMap((d) => d.stops).find((s) => s.id === b.stopId) : undefined;
  return bookingArt(b, stop, aroundOf(trip, b.stopId ?? b.day ?? undefined));
}

import { ticketKind, type TicketKind } from "./groups/ticketSets";
import { kindFile, stopKind, type StopKind } from "./silhouette";
import type { LatLng, Stop, TripDoc, VaultCategory } from "./types";

/** What a paper is for, by its look: the name of its colour (vault.css) and its drawing. An ID card has a sign and no drawing. */
export type PaperTone = TicketKind | "hotel" | "car" | "plan" | "id" | "other";
export interface PaperLook {
  tone: PaperTone;
  art: string | null;
}

/** What kind of ticket a place on the plan needs */
const AT: Partial<Record<StopKind, TicketKind>> = {
  train: "train", bus: "bus", flight: "flight", ship: "boat",
  temple: "temple", "temple-2": "temple", "temple-3": "temple", "temple-4": "temple", stupa: "temple", shrine: "temple", church: "temple", mosque: "temple", pagoda: "temple",
  museum: "museum", fort: "museum", palace: "museum", castle: "museum", monument: "museum", ruins: "museum", columns: "museum", tower: "museum",
  show: "show",
};
const LEG = { train: "train", flight: "flight", boat: "boat" } as const;

function ticketFor(doc: Pick<TripDoc, "title" | "facts">, stop: Stop | undefined, around?: LatLng | null): TicketKind {
  const named = (name: string, coords?: LatLng | null): TicketKind => {
    const kind = ticketKind(name);
    return kind !== "ticket" ? kind : (AT[stopKind({ name, coords, around })] ?? "ticket");
  };
  // Its own name says the most: a train ticket can be for the temple it goes to
  const own = named(doc.title);
  // "Special entry" is for anything with a gate: the stop says for what
  const says = own === "museum" ? named(doc.title.replace(/\b(?:entry|entrance)\b/gi, "")) : own;
  if (says !== "ticket") return says;
  if (doc.facts?.coach) return "train";
  if (stop?.leg) return LEG[stop.leg.mode];
  const there = stop?.place ? named(stop.placeEn || stop.place, stop.coords) : "ticket";
  return there === "ticket" ? own : there;
}

const FILED: Partial<Record<VaultCategory, PaperLook>> = {
  "Car & Road": { tone: "car", art: kindFile("car") },
  "Itinerary & Plans": { tone: "plan", art: kindFile("own-stop") },
  "Personal IDs": { tone: "id", art: null },
  Other: { tone: "other", art: "/art/m-form.jpg" },
};
/** A hotel is a room with a bed, unless its name says it is a palace or the like */
const GRAND = new Set<StopKind>(["palace", "castle", "fort"]);

export function paperLook(doc: Pick<TripDoc, "title" | "category" | "facts">, stop?: Stop, around?: LatLng | null): PaperLook {
  const filed = FILED[doc.category];
  if (filed) return filed;
  if (doc.category === "Hotels & Stays") {
    const kind = stopKind({ name: doc.title, around });
    return { tone: "hotel", art: kindFile(GRAND.has(kind) ? kind : "hotel") };
  }
  const tone = ticketFor(doc, stop, around);
  return { tone, art: `/art/tix-${tone}.jpg` };
}

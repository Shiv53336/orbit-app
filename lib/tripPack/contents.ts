import { sortStops } from "../dates";
import type { NearbyResult } from "../nearby/types";
import { roadFor } from "../roads";
import { isRoadMode, legMode } from "../travel";
import type { Day, Trip, TripDoc } from "../types";
import type { MarkedPlace } from "./types";

/**
 * What goes into a pack besides the map, as plain data. Each part is written as one small JSON file with
 * its size and checksum, so "saved" means read back from the phone and compared, not assumed.
 *
 * The app itself goes on reading the trip from its normal store (lib/repo): this copy is the pack's own
 * proof that the plan is on the phone, and what a later "open from the pack" screen would read.
 */

/** JSON with keys in a fixed order, so the same plan always gives the same bytes and the same checksum. */
export function stableJSON(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]])) : v));
}

export interface PlanPart {
  v: 1;
  tripId: string;
  name: string;
  startDate: string;
  planLanguage?: string;
  /** Days with their stops; a drive's saved road line rides on its stop (Stop.road) */
  days: Day[];
  destinations: NonNullable<Trip["destinations"]>;
  /** The places the sheet lists: see marked.ts */
  marked: MarkedPlace[];
  /** Everything already looked up near the stops on this phone (lib/nearby), by stop id. Missing when nothing was */
  nearby?: Record<string, NearbyResult>;
}

export function planPart(trip: Trip, marked: MarkedPlace[] = [], nearby: Record<string, NearbyResult> = {}): PlanPart {
  return { v: 1, tripId: trip.id, name: trip.name, startDate: trip.startDate, ...(trip.planLanguage ? { planLanguage: trip.planLanguage } : {}), days: trip.days, destinations: trip.destinations ?? [], marked, ...(Object.keys(nearby).length ? { nearby } : {}) };
}

/** Emergency contacts and the leader's pack: who runs the trip, who to call, rooms, "good to know", and the agency's notes on each traveller. */
export interface ContactsPart {
  v: 1;
  tripId: string;
  agency: { name: string; city?: string; phone?: string; leaders: string[] } | null;
  contacts: NonNullable<Trip["contacts"]>;
  stays: NonNullable<Trip["stays"]>;
  info: NonNullable<Trip["info"]>;
  /** Only present on the phones of the people who run the trip: travellers never receive it */
  people: NonNullable<Trip["people"]>;
  members: { id: string; name: string }[];
}

export function contactsPart(trip: Trip): ContactsPart {
  const a = trip.agency;
  return {
    v: 1,
    tripId: trip.id,
    agency: a ? { name: a.name, ...(a.city ? { city: a.city } : {}), ...(a.phone ? { phone: a.phone } : {}), leaders: (a.leaders ?? []).map((uid) => trip.members.find((m) => m.userId === uid)?.name ?? "").filter(Boolean) } : null,
    contacts: trip.contacts ?? [],
    stays: trip.stays ?? [],
    info: trip.info ?? [],
    people: trip.people ?? {},
    members: trip.members.map((m) => ({ id: m.id, name: m.name })),
  };
}

/** How many numbers there are to call: the list the sheet's row counts. */
export function contactCount(trip: Pick<Trip, "contacts" | "agency" | "people">): { urgent: number; all: number } {
  const contacts = trip.contacts ?? [];
  const office = trip.agency?.phone ? 1 : 0;
  const family = Object.values(trip.people ?? {}).filter((p) => p.emergency.trim()).length;
  return { urgent: contacts.filter((c) => c.urgent).length, all: contacts.length + office + family };
}

/** Drives in the plan, and how many of them have their road saved (so the line draws with no signal). A walk, flight, train or boat follows no road and is not counted. */
export function routeCount(days: Pick<Day, "stops">[]): { saved: number; legs: number } {
  const stops = days.flatMap((d) => sortStops(d.stops).filter((s) => s.coords));
  let saved = 0;
  let legs = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    if (!isRoadMode(legMode(stops[i], stops[i + 1]))) continue;
    legs++;
    if (roadFor(stops[i], stops[i + 1])) saved++;
  }
  return { saved, legs };
}

/** The vault files a pack must hold: every document this person can see that has a file. */
export interface TicketFile {
  docId: string;
  title: string;
  blobKey: string;
  bytes: number;
}

export function ticketFiles(docs: Pick<TripDoc, "id" | "title" | "file">[]): TicketFile[] {
  return docs.filter((d) => d.file).map((d) => ({ docId: d.id, title: d.title || d.file!.name, blobKey: d.file!.blobKey, bytes: d.file!.bytes }));
}

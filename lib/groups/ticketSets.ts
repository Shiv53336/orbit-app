/**
 * The tickets of an agency trip as the person who runs it thinks of them: one card for a group ticket, one for a
 * ticket only one traveller has, and one for "a pass for each person", however many files each of them is.
 * The files themselves stay separate documents in the Vault (TripDoc).
 *
 * Pure: no storage and no browser APIs.
 */
import { guests } from "../agency";
import { memberNow } from "../money";
import { nameWords } from "../names";
import { kindFile, stopKind, type StopKind } from "../silhouette";
import type { LatLng, Member, Trip, TripDoc, UserId } from "../types";

export interface TicketSet {
  /** The first document's id: the card's key */
  id: string;
  title: string;
  docs: TripDoc[];
  /** Everyone on the trip, one traveller, or one for each of several */
  who: "all" | "one" | "each";
  /** Member ids it is for, when it is not for everyone */
  for: string[];
  /** False: only the person who added it can see it (kept private until it is sent) */
  sent: boolean;
  stopId: string | null;
  /** It was for one traveller, who is no longer on the trip: nobody will get it */
  gone: boolean;
}

type TripLike = Pick<Trip, "members" | "agency" | "ownerId">;

/** "Train tickets 2/4" is the second file of "Train tickets" (lib/paperName.ts) */
const withoutPart = (title: string) => title.replace(/\s+\d+\/\d+$/, "").trim();

/** "Train tickets for", once the name after it is gone */
const LOOSE_END = /[\s,:;|_–-]+(?:for|of|to|by|from|with|and)$/i;

/** "Asha Kulkarni, train ticket" for Asha Kulkarni is "Train ticket": the card already says whose it is. */
export function titleWithoutName(title: string, name: string): string {
  const words = new Set(nameWords(name));
  if (!words.size) return title;
  const parts = title.split(/(\s+|[,:;|_–-]+)/);
  // "Asha Kulkarni's ticket" names her too
  const word = (p: string) => nameWords(p.replace(/['’]s$/i, ""));
  const is = (p: string) => word(p).length === 1 && words.has(word(p)[0]);
  const found = parts.filter(is);
  // Only when the whole name stands in the title
  if (new Set(found.map((p) => word(p)[0])).size < words.size) return title;
  const rest = parts
    .filter((p) => !is(p))
    .join("")
    .replace(/^[\s,:;|_–-]+|[\s,:;|_–-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(LOOSE_END, "");
  return rest.length > 2 ? rest[0].toUpperCase() + rest.slice(1) : title;
}

/**
 * What belongs on the Tickets page: what the group can open in the Vault, and tickets this person has added but
 * kept to themselves so far. Never an ID, never another private paper of theirs (an invoice, a contract), and
 * not what a traveller added on their own.
 */
export function isAgencyTicket(d: TripDoc, trip: TripLike, uid: UserId): boolean {
  if (d.category === "Personal IDs" || (!d.file && !d.code.trim())) return false;
  if (d.visibility === "private") return d.createdBy === uid && (d.category === "Tickets & Darshan" || !!d.forMemberId);
  return !guests(trip).some((m) => m.userId === d.createdBy);
}

/** The cards, in no special order. Files that belong together (the same name and stop, for the same kind of reader) share one. */
export function ticketSets(docs: TripDoc[], trip: TripLike, uid: UserId): TicketSet[] {
  const sets = new Map<string, TicketSet>();
  for (const d of [...docs].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!isAgencyTicket(d, trip, uid)) continue;
    const sent = d.visibility !== "private";
    const base = withoutPart(d.title);
    // Someone linked to their account since goes by another id now
    const reader = d.forMemberId ? memberNow(trip.members, d.forMemberId) : undefined;
    const gone = !!d.forMemberId && !reader;
    const title = reader ? titleWithoutName(base, reader.name) : base;
    // A group ticket joins another only when it was saved as one of several files; a personal one joins its like
    const together = d.forMemberId || base !== d.title.trim();
    const key = together ? [gone ? `gone ${d.forMemberId}` : d.forMemberId ? "each" : "all", sent, d.stopId ?? "", title.toLowerCase()].join("|") : d.id;
    const to = reader?.id ?? d.forMemberId;
    const set = sets.get(key);
    if (!set) sets.set(key, { id: d.id, title, docs: [d], who: to ? "one" : "all", for: to ? [to] : [], sent, stopId: d.stopId ?? null, gone });
    else {
      set.docs.push(d);
      if (to && !set.for.includes(to)) set.for.push(to);
      if (set.for.length > 1) set.who = "each";
    }
  }
  return [...sets.values()];
}

/**
 * Who has no pass where most of the group has one: at least half of the travellers have theirs, so the rest are
 * most likely waiting for one. Below half it is not a pass for each person, and nobody is called missing.
 */
export function lacking(set: Pick<TicketSet, "who" | "for" | "sent">, trip: TripLike): string[] {
  if (set.who !== "each" || !set.sent) return [];
  const all = guests(trip);
  const has = new Set(set.for);
  const without = all.filter((m) => !has.has(m.id));
  return (all.length - without.length) * 2 >= all.length ? without.map((m) => m.id) : [];
}

/** The server takes about 40 alerts in ten minutes from one phone, so no more than this many people are told at once. */
export const MAX_ALERTS = 30;

/**
 * Tickets for one traveller each: whose phone gets an alert about theirs, and who finds it in Orbit without one.
 * Someone who has not joined has no phone to tell, and is in neither.
 */
export function alertsFor<D extends Pick<TripDoc, "forMemberId">>(docs: D[], members: Member[], max = MAX_ALERTS): { tell: D[][]; quiet: number } {
  const own = new Map<string, D[]>();
  for (const d of docs) {
    const m = d.forMemberId ? memberNow(members, d.forMemberId) : undefined;
    if (m?.userId) own.set(m.id, [...(own.get(m.id) ?? []), d]);
  }
  const all = [...own.values()];
  return { tell: all.slice(0, max), quiet: Math.max(0, all.length - max) };
}

/** Whether every traveller has at least this one: a group ticket, or a pass for each person with nobody left out. */
export function forEveryone(set: Pick<TicketSet, "who" | "for">, trip: TripLike): boolean {
  if (set.who === "all") return true;
  const has = new Set(set.for);
  const all = guests(trip);
  return all.length > 0 && all.every((m) => has.has(m.id));
}

export type TicketKind = "train" | "flight" | "boat" | "bus" | "taxi" | "aarti" | "museum" | "show" | "temple" | "church" | "mosque" | "shrine" | "pagoda" | "stupa" | "fort" | "castle" | "palace" | "park" | "tower" | "monument" | "ticket";

/** What the title says outright, in this order: an airport cab is a cab, and a boat to the aarti is a boat */
const SAID: [TicketKind, RegExp][] = [
  ["taxi", /\b(?:cabs?|taxis?|uber|chauffeur|car (?:hire|rental)|(?:airport|hotel|station) (?:transfer|pick ?up|drop))\b/],
  ["train", /\b(?:trains?|rail|railway|express|metro|irctc|eurostar)\b/],
  ["flight", /\b(?:flights?|fly|air|airlines?|airport|plane|boarding)\b/],
  ["boat", /\b(?:boats?|ferry|ferries|cruise|ship)\b/],
  ["bus", /\b(?:bus|buses|coach)\b/],
  ["aarti", /\b(?:aarti|arti)\b/],
  ["museum", /\b(?:museums?|gallery|galleries)\b/],
  ["temple", /\b(?:darshan|puja|pooja)\b/],
  ["show", /\b(?:shows?|dance|concerts?|events?|theat(?:re|er)|cinema|festival|opera|musical|match)\b/],
];
/** Words that only say it is a ticket: "Theme park day pass" is about a park, and no mountain pass */
const TICKETY = /\b(?:(?:day |season )?pass(?:es)?|tickets?|entry|entrance|entries|admission|bookings?|vouchers?|skip the line)\b/g;
/** Sights with a picture of their own (lib/silhouette.ts knows them by word and by name) */
const SIGHTS: Partial<Record<StopKind, TicketKind>> = {
  church: "church", mosque: "mosque", shrine: "shrine", pagoda: "pagoda", stupa: "stupa",
  fort: "fort", castle: "castle", palace: "palace", museum: "museum", park: "park", tower: "tower", monument: "monument", train: "train", bus: "bus", flight: "flight", ship: "boat", minar: "tower", keep: "tower", spire: "tower", ruins: "monument", columns: "monument", clock: "monument", statue: "monument", theatre: "show", stadium: "show",
};
/** Temples have a drawing for each style (temple-2 and on): on a ticket they are all a temple */
export const sightTicket = (kind: StopKind): TicketKind | undefined => (/^temple(-\d+)?$/.test(kind) ? "temple" : SIGHTS[kind]);

/** What a ticket is for and its drawing, from the words of its title (or of the place it is for): only for its picture and colour. */
export function ticketLook(title: string, coords?: LatLng | null, around?: LatLng | null): { kind: TicketKind; art: string } {
  const t = title.toLowerCase();
  const kind = SAID.find(([, re]) => re.test(t))?.[0];
  if (kind) return { kind, art: kindArt(kind) };
  const about = t.replace(TICKETY, " ").replace(/\s{2,}/g, " ").trim();
  const sight = about ? stopKind({ name: about, coords, around }) : "own-stop";
  const of = sightTicket(sight) ?? "ticket";
  // A minar is no Eiffel Tower: a sight without a ticket of its own is drawn as it is on the Plan
  return { kind: of, art: DRAWN[of] ? kindArt(of) : kindFile(sight) };
}
export const ticketKind = (title: string): TicketKind => ticketLook(title).kind;
export const ticketArt = (title: string): string => ticketLook(title).art;

/** The pictures drawn for tickets; every other kind has the one its place has on the Plan */
const DRAWN: Partial<Record<TicketKind, string>> = { train: "tix-train", flight: "tix-flight", boat: "tix-boat", bus: "tix-bus", taxi: "p-car", temple: "tix-temple", aarti: "tix-show", show: "tix-ticket", ticket: "tix-ticket" };
export const kindArt = (kind: TicketKind): string => `/art/${DRAWN[kind] ?? `p-${kind}`}.jpg`;

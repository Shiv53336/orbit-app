/**
 * The tickets of an agency trip as the person who runs it thinks of them: one card for a group ticket, one for a
 * ticket only one traveller has, and one for "a pass for each person", however many files each of them is.
 * The files themselves stay separate documents in the Vault (TripDoc).
 *
 * Pure: no storage and no browser APIs.
 */
import { guests } from "../agency";
import { nameWords } from "../names";
import type { Trip, TripDoc, UserId } from "../types";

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
}

type TripLike = Pick<Trip, "members" | "agency" | "ownerId">;

/** "Train tickets 2/4" is the second file of "Train tickets" (lib/bookings.ts ticketTitles) */
const withoutPart = (title: string) => title.replace(/\s+\d+\/\d+$/, "").trim();

/** "Asha Kulkarni, train ticket" for Asha Kulkarni is "Train ticket": the card already says whose it is. */
export function titleWithoutName(title: string, name: string): string {
  const words = new Set(nameWords(name));
  if (!words.size) return title;
  const parts = title.split(/(\s+|[,:;|_–-]+)/);
  const is = (p: string) => words.has(nameWords(p)[0] ?? "") && nameWords(p).length === 1;
  const found = parts.filter(is);
  // Only when the whole name stands in the title
  if (new Set(found.map((p) => nameWords(p)[0])).size < words.size) return title;
  const rest = parts
    .filter((p) => !is(p))
    .join("")
    .replace(/^[\s,:;|_–-]+|[\s,:;|_–-]+$/g, "")
    .replace(/\s{2,}/g, " ");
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
  const name = new Map(trip.members.map((m) => [m.id, m.name]));
  const sets = new Map<string, TicketSet>();
  for (const d of [...docs].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!isAgencyTicket(d, trip, uid)) continue;
    const sent = d.visibility !== "private";
    const base = withoutPart(d.title);
    const title = d.forMemberId ? titleWithoutName(base, name.get(d.forMemberId) ?? "") : base;
    // A group ticket joins another only when it was saved as one of several files; a personal one joins its like
    const together = d.forMemberId || base !== d.title.trim();
    const key = together ? [d.forMemberId ? "each" : "all", sent, d.stopId ?? "", title.toLowerCase()].join("|") : d.id;
    const set = sets.get(key);
    if (!set) sets.set(key, { id: d.id, title: d.forMemberId ? title : base, docs: [d], who: d.forMemberId ? "one" : "all", for: d.forMemberId ? [d.forMemberId] : [], sent, stopId: d.stopId ?? null });
    else {
      set.docs.push(d);
      if (d.forMemberId && !set.for.includes(d.forMemberId)) set.for.push(d.forMemberId);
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

/** Whether every traveller has at least this one: a group ticket, or a pass for each person with nobody left out. */
export function forEveryone(set: Pick<TicketSet, "who" | "for">, trip: TripLike): boolean {
  if (set.who === "all") return true;
  const has = new Set(set.for);
  const all = guests(trip);
  return all.length > 0 && all.every((m) => has.has(m.id));
}

export type TicketKind = "train" | "flight" | "boat" | "bus" | "temple" | "museum" | "show" | "ticket";
const KINDS: [TicketKind, RegExp][] = [
  ["train", /\b(train|trains|rail|railway|express|metro|irctc)\b/],
  ["flight", /\b(flight|flights|fly|air|airline|airlines|airport|plane|boarding)\b/],
  ["boat", /\b(boat|boats|ferry|ferries|cruise|ship)\b/],
  ["bus", /\b(bus|buses|coach|cab|taxi)\b/],
  ["temple", /\b(temple|darshan|puja|pooja|mosque|church|shrine|cathedral|monastery)\b/],
  ["show", /\b(show|shows|dance|concert|event|theatre|theater|cinema|festival|aarti)\b/],
  ["museum", /\b(museum|entry|entrance|fort|palace|monument|park|zoo|gallery)\b/],
];

/** What a ticket is for, from the words of its title: only for its picture and colour. */
export function ticketKind(title: string): TicketKind {
  const t = title.toLowerCase();
  return KINDS.find(([, re]) => re.test(t))?.[0] ?? "ticket";
}

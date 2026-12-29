/**
 * Splitting a big trip into named groups: buses that are counted on their own, families and pairs who share a
 * room, and plain lists to pick from (men, women). Optional: a trip with no groups works as it always did.
 *
 * A traveller is on one bus and in one family; a list may overlap with anything. Groups hold member ids, so they
 * work for travellers who never joined the app.
 *
 * Pure: no storage and no browser APIs.
 */
import { travellers } from "../agency";
import { nameOverlap, sameName } from "../names";
import { parsePeople } from "../people";
import type { Member, SubGroup, Trip, UserId } from "../types";

export type GroupKind = SubGroup["kind"];

export const GROUP_NAME_MAX = 30;

/** What each kind is for, in the organiser's words */
export const GROUP_KINDS: { key: GroupKind; label: string; hint: string; example: string }[] = [
  { key: "bus", label: "Bus", hint: "Counted on its own at roll call, by its own leader.", example: "e.g., Bus A" },
  { key: "family", label: "Family or pair", hint: "Kept in the same room when you place rooms.", example: "e.g., Rahman family" },
  { key: "list", label: "List", hint: "A list to pick from when you place rooms, such as men and women.", example: "e.g., Women" },
];

/** A traveller is in one group of these kinds; assigning them to another moves them. */
const ONE_EACH: GroupKind[] = ["bus", "family"];

type TripPeople = Pick<Trip, "members" | "agency" | "ownerId">;

/** The trip's groups, without anyone who has left the trip. */
export function groupsOf(trip: TripPeople & Pick<Trip, "groups">, kind?: GroupKind): SubGroup[] {
  const on = new Set(travellers(trip).map((m) => m.id));
  return (trip.groups ?? []).filter((g) => !kind || g.kind === kind).map((g) => (g.members.every((id) => on.has(id)) ? g : { ...g, members: g.members.filter((id) => on.has(id)) }));
}

/** The group of this kind a traveller is in, if any. */
export function groupOf(groups: SubGroup[], kind: GroupKind, memberId: string): SubGroup | null {
  return groups.find((g) => g.kind === kind && g.members.includes(memberId)) ?? null;
}

/** Travellers in no group of this kind, in the trip's order. */
export function ungrouped(trip: TripPeople & Pick<Trip, "groups">, kind: GroupKind, people: Member[] = travellers(trip)): Member[] {
  const taken = new Set(groupsOf(trip, kind).flatMap((g) => g.members));
  return people.filter((m) => !taken.has(m.id));
}

export function addGroup(groups: SubGroup[], id: string, name: string, kind: GroupKind, leader: UserId | null = null): SubGroup[] {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, GROUP_NAME_MAX);
  if (!clean) return groups;
  return [...groups, { id, name: clean, kind, ...(leader ? { leader } : {}), members: [] }];
}

export function renameGroup(groups: SubGroup[], id: string, name: string): SubGroup[] {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, GROUP_NAME_MAX);
  return clean ? groups.map((g) => (g.id === id ? { ...g, name: clean } : g)) : groups;
}

export function setLeader(groups: SubGroup[], id: string, leader: UserId | null): SubGroup[] {
  return groups.map((g) => (g.id === id ? { ...g, leader } : g));
}

export function removeGroup(groups: SubGroup[], id: string): SubGroup[] {
  return groups.filter((g) => g.id !== id);
}

/** Puts people in a group. For a bus or a family that takes them out of the one they were in. */
export function assign(groups: SubGroup[], groupId: string, memberIds: string[]): SubGroup[] {
  const to = groups.find((g) => g.id === groupId);
  if (!to || !memberIds.length) return groups;
  const moving = new Set(memberIds);
  const exclusive = ONE_EACH.includes(to.kind);
  return groups.map((g) => {
    if (g.id === groupId) return { ...g, members: [...g.members, ...[...moving].filter((id) => !g.members.includes(id))] };
    if (exclusive && g.kind === to.kind && g.members.some((id) => moving.has(id))) return { ...g, members: g.members.filter((id) => !moving.has(id)) };
    return g;
  });
}

export function unassign(groups: SubGroup[], groupId: string, memberIds: string[]): SubGroup[] {
  const out = new Set(memberIds);
  return groups.map((g) => (g.id === groupId ? { ...g, members: g.members.filter((id) => !out.has(id)) } : g));
}

/**
 * "Split evenly": everyone not on a bus yet goes to the emptiest bus, one family at a time so a family rides
 * together. Returns the groups unchanged when there is no group of that kind.
 */
export function splitEvenly(groups: SubGroup[], people: Member[], kind: GroupKind = "bus"): SubGroup[] {
  const targets = groups.filter((g) => g.kind === kind);
  if (!targets.length) return groups;
  const taken = new Set(targets.flatMap((g) => g.members));
  const free = people.filter((m) => !taken.has(m.id)).map((m) => m.id);
  const isFree = new Set(free);
  // Families first, biggest first; then the people on their own, in list order
  const units: string[][] = [];
  const inUnit = new Set<string>();
  if (kind !== "family")
    for (const fam of groups.filter((g) => g.kind === "family")) {
      const unit = fam.members.filter((id) => isFree.has(id));
      if (unit.length > 1) {
        units.push(unit);
        unit.forEach((id) => inUnit.add(id));
      }
    }
  units.sort((a, b) => b.length - a.length);
  for (const id of free) if (!inUnit.has(id)) units.push([id]);

  // Someone who leads now, or has left, still stands on the bus they were on and takes no seat of the ones counted here
  const counted = new Set(people.map((m) => m.id));
  const size = new Map(targets.map((g) => [g.id, g.members.filter((id) => counted.has(id)).length]));
  const add = new Map<string, string[]>(targets.map((g) => [g.id, []]));
  for (const unit of units) {
    // The emptiest group; the first of equals, so Bus A fills before Bus B
    const to = targets.reduce((best, g) => (size.get(g.id)! < size.get(best.id)! ? g : best), targets[0]);
    add.get(to.id)!.push(...unit);
    size.set(to.id, size.get(to.id)! + unit.length);
  }
  return groups.map((g) => (add.get(g.id)?.length ? { ...g, members: [...g.members, ...add.get(g.id)!] } : g));
}

/** "Bus A 20, Bus B 19": how many of `people` each group of this kind holds, as the list on the screen counts them. */
export function sizesLine(groups: SubGroup[], people: Pick<Member, "id">[], kind: GroupKind = "bus"): string {
  const counted = new Set(people.map((m) => m.id));
  return groups
    .filter((g) => g.kind === kind)
    .map((g) => `${g.name} ${g.members.filter((id) => counted.has(id)).length}`)
    .join(", ");
}

export interface PastedMatch {
  /** Travellers the pasted names are, in the order pasted */
  found: Member[];
  /** Lines that are nobody on this trip, or could be two people */
  unknown: string[];
}

/**
 * A pasted list of names ("1) Siti Aminah, 2) Hafiz Rahman", one per line or comma-separated) as travellers of this
 * trip. A name is taken when it is one traveller's name, or fits exactly one; a name that fits two is left for the
 * organiser to pick by hand.
 */
export function matchPasted(text: string, people: Member[]): PastedMatch {
  const found: Member[] = [];
  const unknown: string[] = [];
  const used = new Set<string>();
  for (const { name } of parsePeople(text)) {
    const exact = people.filter((m) => sameName(m.name, name));
    let hit: Member | null = exact.length === 1 ? exact[0] : null;
    if (!hit && !exact.length) {
      const fits = people.map((m) => ({ m, n: nameOverlap(m.name, name) })).filter((x) => x.n > 0);
      const best = Math.max(0, ...fits.map((x) => x.n));
      const top = fits.filter((x) => x.n === best);
      if (top.length === 1) hit = top[0].m;
    }
    if (!hit) unknown.push(name);
    else if (!used.has(hit.id)) {
      used.add(hit.id);
      found.push(hit);
    }
  }
  return { found, unknown };
}

export interface Leader {
  uid: UserId;
  name: string;
}

/** Who can lead a group: the agency's own account and the trip's tour leaders. */
export function leadersOf(trip: Pick<Trip, "members" | "agency">): Leader[] {
  const a = trip.agency;
  if (!a) return [];
  const name = (uid: UserId) => trip.members.find((m) => m.userId === uid)?.name ?? "";
  return [{ uid: a.ownerId, name: name(a.ownerId) || a.name }, ...(a.leaders ?? []).filter((uid) => uid !== a.ownerId).map((uid) => ({ uid, name: name(uid) || "Tour leader" }))];
}

/** A group's leader, if they still run the trip. Someone who stopped being a tour leader no longer leads a group. */
export function leaderOf(trip: Pick<Trip, "members" | "agency">, group: Pick<SubGroup, "leader">): Leader | null {
  return (group.leader && leadersOf(trip).find((l) => l.uid === group.leader)) || null;
}

/** "Bus A" then "Bus B": the next free name for a new group. */
export function nextGroupName(groups: SubGroup[], kind: GroupKind): string {
  if (kind !== "bus") return "";
  const names = new Set(groups.map((g) => g.name.toLowerCase()));
  for (const letter of "ABCDEFGHJKLMNPQRSTUVWXYZ") if (!names.has(`bus ${letter.toLowerCase()}`)) return `Bus ${letter}`;
  return "";
}

/**
 * Rooming for a big group: how many a room type holds, placing several people at once, starting the next hotel
 * from the last one, and keeping families and pairs together. The rooming list itself is still Trip.stays.
 *
 * Pure: no storage and no browser APIs.
 */
import { roomingText, stayState } from "../agency";
import type { Member, Room, Stay, SubGroup, Trip } from "../types";

const HOLDS: [RegExp, number][] = [
  [/\b(single|sgl|solo)\b/, 1],
  [/\b(twin|double|dbl|couple|queen|king)\b/, 2],
  [/\b(triple|trpl|tpl)\b/, 3],
  [/\b(quad|quadruple)\b/, 4],
  [/\b(quin|quint|quintuple)\b/, 5],
];

/**
 * How many people a room type holds: 4 for "Quad", 2 for "Twin", 6 for "6-bed dorm". null when the type does not
 * say ("Suite", "Family", nothing): such a room takes whoever is put in it.
 */
export function roomCapacity(kind: string): number | null {
  const k = kind.trim().toLowerCase();
  if (!k) return null;
  // "6-bed dorm", "4 pax", "5 sharing", or just "3"
  const n = /^(\d{1,2})$/.exec(k) ?? /\b(\d{1,2})[\s-]*(?:beds?|bedded|pax|people|persons?|sharing)\b/.exec(k);
  if (n && Number(n[1]) > 0) return Number(n[1]);
  for (const [word, holds] of HOLDS) if (word.test(k)) return holds;
  return null;
}

/** Beds still free, or null when the room type does not say how many it holds. */
export function bedsFree(room: Pick<Room, "kind" | "members">): number | null {
  const cap = roomCapacity(room.kind);
  return cap == null ? null : cap - room.members.length;
}

/** "Room 201", or "Twin 3" for a room the hotel has not numbered yet (`index` counts from 0 in the stay). */
export function roomName(room: Pick<Room, "no" | "kind">, index: number): string {
  return room.no.trim() ? `Room ${room.no.trim()}` : `${room.kind.trim() || "Room"} ${index + 1}`;
}

/** The same name for one of a stay's own rooms, when the caller has the stay and not the position (roomsOf in lib/agency.ts). */
export function roomIn(stay: Pick<Stay, "rooms">, room: Pick<Room, "id" | "no" | "kind">): string {
  return roomName(room, Math.max(0, stay.rooms.findIndex((r) => r.id === room.id)));
}

/** People who still need a room at one hotel or more. Someone with no room at two hotels is one person, not two. */
export function needRoom(trip: Pick<Trip, "members" | "agency" | "ownerId" | "stays">): number {
  return new Set((trip.stays ?? []).flatMap((s) => stayState(trip, s).unplaced.map((m) => m.id))).size;
}

/**
 * The hotel stays without anyone who is no longer on the list. Someone taken off by an older app version is still
 * named in their room there, where they would hold a bed nobody can use.
 */
export function staysOf(trip: Pick<Trip, "members" | "stays">): Stay[] {
  const on = new Set(trip.members.map((m) => m.id));
  const gone = (r: Room) => r.members.some((id) => !on.has(id));
  return (trip.stays ?? []).map((s) => (s.rooms.some(gone) ? { ...s, rooms: s.rooms.map((r) => (gone(r) ? { ...r, members: r.members.filter((id) => on.has(id)) } : r)) } : s));
}

/** "2 of 4", "3 people" */
export function roomFill(room: Pick<Room, "kind" | "members">): string {
  const cap = roomCapacity(room.kind);
  const n = room.members.length;
  return cap == null ? (n === 1 ? "1 person" : `${n} people`) : `${n} of ${cap}`;
}

export type Placed = { ok: true; stays: Stay[] } | { ok: false; reason: string };

/**
 * Puts several travellers in one room at once. Refused, with the reason in words, when the room type holds fewer:
 * a Quad holds four. Nobody ends up in two rooms at one stay.
 */
export function placeMany(stays: Stay[], stayId: string, roomId: string, memberIds: string[]): Placed {
  const stay = stays.find((s) => s.id === stayId);
  const index = stay?.rooms.findIndex((r) => r.id === roomId) ?? -1;
  if (!stay || index < 0) return { ok: false, reason: "That room is no longer on the list." };
  const room = stay.rooms[index];
  const coming = [...new Set(memberIds)].filter((id) => !room.members.includes(id));
  if (!coming.length) return { ok: true, stays };
  const cap = roomCapacity(room.kind);
  const after = room.members.length + coming.length;
  if (cap != null && after > cap) {
    const free = Math.max(0, cap - room.members.length);
    const type = room.kind.trim();
    const holds = `${roomName(room, index)} is a ${type}: it holds ${cap}.`;
    return { ok: false, reason: free === 0 ? `${holds} It is full.` : `${holds} It has room for ${free} more, not ${coming.length}.` };
  }
  const moving = new Set(coming);
  return {
    ok: true,
    stays: stays.map((s) => (s.id !== stayId ? s : { ...s, rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, members: [...r.members, ...coming] } : r.members.some((id) => moving.has(id)) ? { ...r, members: r.members.filter((id) => !moving.has(id)) } : r)) })),
  };
}

/** Rooms holding more people than their type says (from before the limit was checked). */
export function overfull(stay: Stay): Room[] {
  return stay.rooms.filter((r) => (bedsFree(r) ?? 0) < 0);
}

/**
 * The next hotel's rooms, started from the last hotel's: the same room types with the same people in them, and
 * no room numbers (the new hotel gives its own). People who have left the trip are not carried.
 */
export function carryRooms(from: Stay, onTrip: Member[], newId: () => string): Room[] {
  const on = new Set(onTrip.map((m) => m.id));
  return from.rooms.map((r) => ({ id: newId(), no: "", kind: r.kind, members: r.members.filter((id) => on.has(id)) })).filter((r) => r.members.length);
}

export interface FamilySplit {
  family: SubGroup;
  /** The rooms its people are in at this stay */
  rooms: Room[];
  /** Its people with no room yet */
  unplaced: number;
}

/** Families and pairs who are not all in one room at this stay (in two rooms, or some placed and some not). */
export function splitFamilies(stay: Stay, families: SubGroup[]): FamilySplit[] {
  const out: FamilySplit[] = [];
  for (const family of families) {
    if (family.members.length < 2) continue;
    const rooms = stay.rooms.filter((r) => r.members.some((id) => family.members.includes(id)));
    const placed = rooms.reduce((n, r) => n + r.members.filter((id) => family.members.includes(id)).length, 0);
    const unplaced = family.members.length - placed;
    if (rooms.length > 1 || (rooms.length === 1 && unplaced > 0)) out.push({ family, rooms, unplaced });
  }
  return out;
}

export interface FamiliesPlaced {
  stays: Stay[];
  /** Families that now share a room */
  placed: SubGroup[];
  /** Families no empty room is big enough for */
  left: SubGroup[];
}

/**
 * "Place families together": each family or pair with nobody placed yet takes the smallest empty room that holds
 * all of them; one that is partly placed joins its room when there is space. The biggest families choose first.
 * A room whose type does not say how many it holds is used only when no sized room fits.
 */
export function placeFamilies(stays: Stay[], stayId: string, families: SubGroup[]): FamiliesPlaced {
  let out = stays;
  const placed: SubGroup[] = [];
  const left: SubGroup[] = [];
  const todo = [...families].filter((f) => f.members.length > 1).sort((a, b) => b.members.length - a.members.length);
  for (const family of todo) {
    const stay = out.find((s) => s.id === stayId);
    if (!stay) break;
    const inRoom = stay.rooms.filter((r) => r.members.some((id) => family.members.includes(id)));
    const waiting = family.members.filter((id) => !inRoom.some((r) => r.members.includes(id)));
    if (!waiting.length || inRoom.length > 1) continue; // already together, or split by hand: left as the organiser made it
    const fits = (r: Room, n: number) => (bedsFree(r) ?? Infinity) >= n;
    const target = inRoom.length
      ? fits(inRoom[0], waiting.length)
        ? inRoom[0]
        : null
      : (stay.rooms
          .filter((r) => !r.members.length && fits(r, waiting.length))
          .sort((a, b) => (roomCapacity(a.kind) ?? 99) - (roomCapacity(b.kind) ?? 99))[0] ?? null);
    const done = target ? placeMany(out, stayId, target.id, waiting) : null;
    if (done?.ok) {
      out = done.stays;
      placed.push(family);
    } else left.push(family);
  }
  return { stays: out, placed, left };
}

export interface UnplacedBlock {
  /** null: people in no family or pair */
  family: SubGroup | null;
  people: Member[];
}

/** The travellers with no room, families and pairs first and kept side by side, so one tap picks a family. */
export function unplacedBlocks(unplaced: Member[], families: SubGroup[]): UnplacedBlock[] {
  const blocks: UnplacedBlock[] = [];
  const taken = new Set<string>();
  for (const family of families) {
    const people = unplaced.filter((m) => family.members.includes(m.id) && !taken.has(m.id));
    if (people.length < 2) continue;
    people.forEach((m) => taken.add(m.id));
    blocks.push({ family, people });
  }
  const rest = unplaced.filter((m) => !taken.has(m.id));
  if (rest.length) blocks.push({ family: null, people: rest });
  return blocks;
}

/**
 * The rooming list as text for the hotel, as before (lib/agency.ts roomingText). A room the hotel has not numbered
 * yet is listed by its type, so the list can go out before the numbers come back.
 */
export function roomingListText(trip: Pick<Trip, "name" | "members" | "agency" | "ownerId">, stay: Stay): string {
  return roomingText(trip, { ...stay, rooms: stay.rooms.map((r, i) => (r.no.trim() ? r : { ...r, no: roomName(r, i), kind: "" })) });
}

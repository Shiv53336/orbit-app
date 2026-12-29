/**
 * What the Rooms page needs besides the rooming itself (rooming.ts): the beds of a room in words, a hotel's rooms
 * made from "12 rooms for 2, 1 for 3", the next room number, and which hotel the plan names for which nights.
 *
 * Pure: no storage and no browser APIs.
 */
import { addDays, dayDate, fmtSpan, toISODate } from "../dates";
import type { Day, Room, Stay, SubGroup, Trip } from "../types";
import { bedsFree, placeFamilies, roomCapacity, splitFamilies, type FamilySplit } from "./rooming";

/** The word saved for a room with this many beds. Hotels know these; any other type can still be typed. */
const KIND: Record<number, string> = { 1: "Single", 2: "Twin", 3: "Triple", 4: "Quad" };

/** The type to save when a number of beds is picked. A type that already holds that many stays as written ("Double"). */
export function kindForBeds(beds: number, current = ""): string {
  return roomCapacity(current) === beds ? current.trim() : (KIND[beds] ?? `${beds} beds`);
}

const beds = (n: number) => (n === 1 ? "1 bed" : `${n} beds`);

/** "2 beds"; "Double, 2 beds" when the type is not the usual word; "Suite" when it does not say how many it holds. */
export function bedsLine(room: Pick<Room, "kind">): string {
  const cap = roomCapacity(room.kind);
  const kind = room.kind.trim();
  if (cap == null) return kind || "Any number of people";
  return !kind || kind.toLowerCase() === (KIND[cap] ?? "").toLowerCase() || /^\d/.test(kind) ? beds(cap) : `${kind}, ${beds(cap)}`;
}

/** Whether the room still wants people: a free bed, or nobody yet in a room whose type does not say how many it holds. */
export function wantsPeople(room: Pick<Room, "kind" | "members">): boolean {
  const free = bedsFree(room);
  return free == null ? room.members.length === 0 : free > 0;
}

/** Whether `count` more people can go in. A room that does not say how many it holds takes anyone. */
export function hasSpaceFor(room: Pick<Room, "kind" | "members">, count: number): boolean {
  const free = bedsFree(room);
  return free == null || free >= count;
}

/** The room to fill after this one, going round the list: the next that still wants people. Null when there is none. */
export function nextRoom(rooms: Room[], afterId: string): Room | null {
  const i = rooms.findIndex((r) => r.id === afterId);
  return [...rooms.slice(i + 1), ...rooms.slice(0, Math.max(0, i))].find((r) => r.id !== afterId && wantsPeople(r)) ?? null;
}

/** How many rooms of each size: rooms for 2, for 3, for 1 */
export type RoomCounts = Record<1 | 2 | 3, number>;

/** A start for the hotel form: everyone in twos, and one room for three when the number is odd. */
export function countsFor(people: number): RoomCounts {
  if (people <= 1) return { 1: people, 2: 0, 3: 0 };
  return people % 2 ? { 1: 0, 2: (people - 3) / 2, 3: 1 } : { 1: 0, 2: people / 2, 3: 0 };
}

export const bedsIn = (c: RoomCounts): number => c[1] + 2 * c[2] + 3 * c[3];

/** "201" to "202", "A09" to "A10", "" when it does not end in a number. */
export function after(no: string): string {
  const m = /^(.*?)(\d+)$/.exec(no.trim());
  return m ? m[1] + String(Number(m[2]) + 1).padStart(m[2].length, "0") : "";
}

/** Empty rooms of these sizes, numbered on from `first` when it is given; without it the hotel's numbers come later. */
export function roomsFrom(c: RoomCounts, first: string, newId: () => string): Room[] {
  let no = first.trim();
  return ([2, 3, 1] as const).flatMap((size) =>
    Array.from({ length: c[size] }, () => {
      const room: Room = { id: newId(), no, kind: KIND[size], members: [] };
      no = after(no);
      return room;
    }),
  );
}

/** The number to offer for one more room: one past the highest. Empty when the numbers are not plain ones. */
export function nextRoomNo(rooms: Pick<Room, "no">[]): string {
  const nums = rooms.map((r) => r.no.trim()).filter((n) => /^\d+$/.test(n));
  if (nums.length) return after(nums.reduce((a, b) => (Number(b) > Number(a) ? b : a)));
  return after(rooms[rooms.length - 1]?.no ?? "");
}

export interface PlanStay {
  hotel: string;
  /** The day of the trip people check in, from 1 */
  day: number;
  nights: number;
}

/** The first hotel the day plan names that has no rooming list yet, with the nights it is named for. */
export function planStay(trip: { days: Pick<Day, "stay">[]; stays?: Pick<Stay, "hotel">[] }): PlanStay | null {
  const key = (s: string | undefined | null) => (s ?? "").trim().toLowerCase();
  const known = new Set((trip.stays ?? []).map((s) => key(s.hotel)));
  const at = trip.days.findIndex((d) => key(d.stay) && !known.has(key(d.stay)));
  if (at < 0) return null;
  let to = at;
  while (key(trip.days[to + 1]?.stay) === key(trip.days[at].stay)) to++;
  // Nobody sleeps there after the last day of the trip
  const nights = Math.min(to - at + 1, Math.max(1, trip.days.length - 1 - at));
  return { hotel: trip.days[at].stay!.trim(), day: at + 1, nights };
}

/** "9 to 12 January, 3 nights", as it is kept on the stay. */
export function stayWhen(trip: Pick<Trip, "startDate">, day: number, nights: number): string {
  const inn = dayDate(trip, day);
  return `${fmtSpan(toISODate(inn), toISODate(addDays(inn, nights)))}, ${nights} night${nights === 1 ? "" : "s"}`;
}

/**
 * What to call each stay where several stand side by side. A hotel the group comes back to is told apart by its
 * nights ("Hotel Ganges View, 1 night, 12 January"), or by which stay it is when the nights are not written down.
 */
export function stayNames(stays: Pick<Stay, "id" | "hotel" | "when">[]): Map<string, string> {
  const key = (s: Pick<Stay, "hotel">) => s.hotel.trim().toLowerCase();
  return new Map(
    stays.map((s) => {
      const same = stays.filter((x) => key(x) === key(s));
      const hotel = s.hotel.trim();
      if (same.length < 2) return [s.id, hotel];
      const when = s.when.trim();
      return [s.id, when && same.every((x) => x === s || x.when.trim() !== when) ? `${hotel}, ${when}` : `${hotel}, stay ${same.indexOf(s) + 1}`];
    }),
  );
}

export interface FamilyNews {
  /** In two rooms, or some with a room and some without */
  apart: FamilySplit[];
  /** "Room together" puts these in one room, as things stand */
  can: SubGroup[];
  /** Nobody of them has a room, and no empty room holds them all */
  cannot: SubGroup[];
}

/** Families and pairs that are not in one room at this stay. `can` is worked out by the same steps the button takes, so it never promises more. */
export function familyNews(stays: Stay[], stayId: string, families: SubGroup[]): FamilyNews {
  const stay = stays.find((s) => s.id === stayId);
  if (!stay || !stay.rooms.length) return { apart: [], can: [], cannot: [] };
  const apart = splitFamilies(stay, families);
  const { placed, left } = placeFamilies(stays, stayId, families);
  return { apart, can: placed, cannot: left.filter((f) => !apart.some((a) => a.family.id === f.id)) };
}

/** The most windows the drawing has room for */
export const WINDOWS = 24;
/**
 * How each window is lit, from how each room stands (0 nobody, 1 some, 2 full). Up to 24 rooms have a window each;
 * more share them evenly, so that a hotel that is half full looks half full. A shared window is fully lit only when
 * all of its rooms are.
 */
export function hotelWindows(rooms: (0 | 1 | 2)[]): (0 | 1 | 2)[] {
  if (rooms.length <= WINDOWS) return rooms;
  return Array.from({ length: WINDOWS }, (_, i) => {
    const mine = rooms.slice(Math.floor((i * rooms.length) / WINDOWS), Math.floor(((i + 1) * rooms.length) / WINDOWS));
    return mine.every((r) => r === 2) ? 2 : mine.some((r) => r > 0) ? 1 : 0;
  });
}

/** The hotel drawing: how many windows to a row, so the block of rooms fills up evenly and stays tall enough to read. */
export function windowColumns(rooms: number): number {
  let best = 4;
  let least = Infinity;
  for (const c of [4, 5, 6]) {
    const rows = Math.ceil(rooms / c) || 1;
    const waste = rows * c - rooms + Math.abs(c - rows) * 0.6;
    if (waste < least) [best, least] = [c, waste];
  }
  return best;
}

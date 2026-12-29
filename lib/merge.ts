import { sortStops } from "./dates";
import { mergeGroups, mergeRollCall } from "./groups/sync";
import { trimLog } from "./planLog";
import type { Day, Member, PlanChange, Stay, Stop, SubGroup, Trip, TripUpdate } from "./types";

/**
 * Three-way merge for a trip document, so two people (or a phone that was offline for hours) can
 * change the same trip without erasing each other.
 *
 * A trip keeps its plan, members and agency lists inside one document, and Firestore replaces an
 * array whole. So a write here is never "the new array": it is what this person changed, from the
 * version they were looking at (`before`) to the one they made (`after`), applied to whatever the
 * server holds now (`theirs`). Applying the same change twice gives the same result.
 *
 * Pure: no storage and no browser APIs.
 */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Deep equality for plain data. A key set to undefined counts as missing, as it does in Firestore. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) return false;
  return true;
}

type Row = Obj & { id: string };
const isRows = (v: unknown): v is Row[] => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === "string");

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Field by field: what I changed wins, everything else stays as it is on the server. Values are whole (a pin is one value). */
function mergeFields<T extends object>(before: T, after: T, theirs: T): T {
  const b = before as Obj;
  const a = after as Obj;
  const out: Obj = { ...(theirs as Obj) };
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (same(b[k], a[k])) continue;
    if (a[k] === undefined) delete out[k];
    else if (isRows(b[k]) && isRows(a[k]) && isRows(out[k])) out[k] = mergeRows(b[k] as Row[], a[k] as Row[], out[k] as Row[]);
    // Who shares a room: two people placing different travellers in it both keep their work
    else if (k === "members" && isIds(b[k]) && isIds(a[k]) && isIds(out[k])) out[k] = mergeSet(b[k] as string[], a[k] as string[], out[k] as string[]);
    else out[k] = a[k];
  }
  return out as T;
}

/** Lists of things with an id (members, contacts, rooms): each one is added, removed or changed on its own. */
export function mergeRows<T extends { id: string }>(before: T[], after: T[], theirs: T[]): T[] {
  const B = new Map(before.map((x) => [x.id, x]));
  const T_ = new Map(theirs.map((x) => [x.id, x]));
  const A = new Map(after.map((x) => [x.id, x]));
  const out: T[] = [];
  // My order first: it is the one I was looking at
  for (const a of after) {
    const b = B.get(a.id);
    const t = T_.get(a.id);
    if (t) out.push(b ? mergeFields(b, a, t) : t);
    else if (!b) out.push(a); // new, and not on the server yet
    // else: someone else removed it meanwhile
  }
  for (const t of theirs) if (!A.has(t.id) && !B.has(t.id)) out.push(t);
  return out;
}

/** Plain lists of ids (tour leaders, who is here): additions and removals, not the whole list. */
export function mergeSet(before: string[], after: string[], theirs: string[]): string[] {
  const b = new Set(before);
  const a = new Set(after);
  const out = theirs.filter((x) => a.has(x) || !b.has(x));
  for (const x of after) if (!b.has(x) && !out.includes(x)) out.push(x);
  return out;
}

const metaOf = (d: Day): Omit<Day, "stops"> => {
  const { stops: _stops, ...meta } = d;
  return meta;
};

function byId(days: Day[]): Map<string, { day: number; stop: Stop }> {
  const m = new Map<string, { day: number; stop: Stop }>();
  days.forEach((d, day) => d.stops.forEach((stop) => m.set(stop.id, { day, stop })));
  return m;
}

/** What a person writes on a stop. A tick, a shifted time or a pin found by the search does not bring a removed stop back. */
const WRITTEN: (keyof Stop)[] = ["place", "note", "chips", "closesAt", "stayMin"];
const wroteOn = (before: Stop, after: Stop): boolean => WRITTEN.some((k) => !same(before[k] || null, after[k] || null));

/**
 * Two people gave one day a new order at the same time, each swapping other stops: put together stop by stop that left
 * two stops at one time and none at another, an order nobody chose. An order is one thing: mine, saved last, stands
 * whole, on the day's times as they are now (so a day the other one moved by half an hour stays moved).
 */
function reordered(before: Day[], after: Day[], theirs: Day[]): Map<number, Map<string, string>> {
  const out = new Map<number, Map<string, string>>();
  after.forEach((a, i) => {
    const [b, t] = [before[i], theirs[i]];
    if (!b || !t) return;
    const was = new Map(b.stops.map((s) => [s.id, s.time]));
    const now = new Map(t.stops.map((s) => [s.id, s.time]));
    const shared = sortStops(a.stops.filter((s) => was.has(s.id) && now.has(s.id)));
    const slots = (list: (string | undefined)[]) => [...list].sort().join();
    const mine = shared.some((s) => was.get(s.id) !== s.time) && slots(shared.map((s) => s.time)) === slots(shared.map((s) => was.get(s.id)));
    if (!mine) return;
    // Stop by stop, what I changed is mine and the rest is theirs: only two stops that end up at one time are a mix nobody chose
    const both = shared.map((s) => (was.get(s.id) !== s.time ? s.time : now.get(s.id)!));
    const clash = shared.some((s, j) => shared.some((o, k) => k > j && both[j] === both[k] && s.time !== o.time && now.get(s.id) !== now.get(o.id)));
    if (!clash) return;
    const free = shared.map((s) => now.get(s.id)!).sort();
    out.set(i, new Map(shared.map((s, k) => [s.id, free[k]])));
  });
  return out;
}

/**
 * I renamed the stop while the search, on another phone, found a pin for its old name: "Hotel Sea View" would stand
 * where Hotel Raj is. That pin goes, and the stop is looked for by its new name.
 */
function ownPin(stop: Stop): Stop {
  if (!stop.pin || stop.pin.for === stop.place) return stop;
  const { pin: _pin, coords: _coords, ...rest } = stop;
  return { ...rest, pinQuery: stop.place };
}

/** The plan: stops are followed by id across days, so a tick, a move and three new stops can all land. */
export function mergeDays(before: Day[], after: Day[], theirs: Day[]): Day[] {
  if (same(before, after)) return theirs;
  if (same(before, theirs)) return after;
  const B = byId(before);
  const A = byId(after);
  const T_ = byId(theirs);
  const slots: Stop[][] = [];
  const resort = new Set<number>();
  const place = (day: number, stop: Stop) => (slots[day] ??= []).push(stop);

  for (const [id, t] of T_) {
    const b = B.get(id);
    const a = A.get(id);
    if (b && !a) continue; // I removed it
    if (!b || !a) {
      place(t.day, t.stop); // theirs alone, or mine and already saved
      continue;
    }
    const stop = ownPin(mergeFields(b.stop, a.stop, t.stop));
    const day = a.day !== b.day ? a.day : t.day;
    if (day !== t.day || stop.time !== t.stop.time) resort.add(day);
    place(day, stop);
  }
  for (const [id, a] of A)
    // New from me, or removed by someone else while I wrote on it: what was typed is not lost, so the stop stays, as it
    // does when both phones are online (lib/ops.ts editStop)
    if (!T_.has(id) && (!B.has(id) || wroteOn(B.get(id)!.stop, a.stop))) {
      place(a.day, a.stop);
      resort.add(a.day);
    }

  for (const [i, times] of reordered(before, after, theirs)) {
    slots[i] = (slots[i] ?? []).map((s) => (times.has(s.id) && times.get(s.id) !== s.time ? { ...s, time: times.get(s.id)! } : s));
    resort.add(i);
  }

  // A trip I shortened keeps any day someone else has put a stop on
  const wanted = after.length !== before.length ? after.length : theirs.length;
  const n = Math.max(wanted, slots.length);
  return Array.from({ length: n }, (_, i) => {
    const t = theirs[i];
    const b = before[i];
    const a = after[i];
    const meta = t ? (a && b ? mergeFields(metaOf(b), metaOf(a), metaOf(t)) : metaOf(t)) : a ? metaOf(a) : b ? metaOf(b) : { title: `Day ${i + 1}` };
    const stops = slots[i] ?? [];
    return { ...meta, stops: resort.has(i) ? sortStops(stops) : stops };
  });
}

/**
 * One room per traveller in each stay. Rooms merge person by person, so when two of the staff (or one who
 * was offline) move the same traveller to different rooms, both moves were kept and the hotel's rooming
 * list showed that person twice. Whoever saves now wins for the people they moved; anyone else found in two
 * rooms keeps the first.
 */
function oneRoomEach(before: Stay[], after: Stay[], merged: Stay[]): Stay[] {
  const roomOf = (stay: Stay | undefined) => new Map((stay?.rooms ?? []).flatMap((r) => (r.members ?? []).map((m) => [m, r.id] as const)));
  return merged.map((stay) => {
    const was = roomOf(before.find((s) => s.id === stay.id));
    const mine = roomOf(after.find((s) => s.id === stay.id));
    const rooms = new Set(stay.rooms.map((r) => r.id));
    const place = new Map<string, string>();
    let twice = false;
    for (const r of stay.rooms) {
      for (const m of r.members ?? []) {
        if (!place.has(m)) place.set(m, r.id);
        else twice = true;
      }
    }
    if (!twice) return stay;
    for (const [m, room] of mine) if (was.get(m) !== room && rooms.has(room)) place.set(m, room);
    return { ...stay, rooms: stay.rooms.map((r) => ({ ...r, members: [...new Set(r.members)].filter((m) => place.get(m) === r.id) })) };
  });
}

/**
 * The people on the trip. A name I took off the list stays when someone has joined under it meanwhile: they hold the
 * trip's code and an account on it, and without their place on the list the trip would not open for them.
 */
function mergeMembers(before: Member[], after: Member[], theirs: Member[]): Member[] {
  const [had, kept] = [new Map(before.map((m) => [m.id, m])), new Set(after.map((m) => m.id))];
  const out = mergeRows(before as unknown as Row[], after as unknown as Row[], theirs as unknown as Row[]) as unknown as Member[];
  return [...out, ...theirs.filter((m) => m.userId && !kept.has(m.id) && had.get(m.id)?.userId === null)];
}

type Pay = NonNullable<Trip["pay"]>;
type Roll = NonNullable<Trip["rollCall"]>;
type Agency = NonNullable<Trip["agency"]>;

/** One top-level field of the trip, merged the way that field needs. */
export function mergeField<K extends keyof Trip>(key: K, before: Trip[K], after: Trip[K], theirs: Trip[K]): Trip[K] {
  if (same(before, after)) return theirs;
  if (same(before, theirs)) return after;
  const out = ((): unknown => {
    switch (key) {
      case "days":
        return theirs ? mergeDays((before ?? []) as Day[], (after ?? []) as Day[], theirs as Day[]) : after;
      case "memberUserIds":
      case "lookers":
        return mergeSet((before ?? []) as string[], (after ?? []) as string[], (theirs ?? []) as string[]);
      case "stays":
        return oneRoomEach((before ?? []) as Stay[], (after ?? []) as Stay[], mergeRows((before ?? []) as unknown as Row[], (after ?? []) as unknown as Row[], (theirs ?? []) as unknown as Row[]) as unknown as Stay[]);
      case "members":
        return mergeMembers((before ?? []) as Member[], (after ?? []) as Member[], (theirs ?? []) as Member[]);
      case "contacts":
      case "info":
      case "meetingPoints":
        return mergeRows((before ?? []) as unknown as Row[], (after ?? []) as unknown as Row[], (theirs ?? []) as unknown as Row[]);
      case "updates":
        return (mergeRows((before ?? []) as unknown as Row[], (after ?? []) as unknown as Row[], (theirs ?? []) as unknown as Row[]) as unknown as TripUpdate[]).sort((x, y) => y.at - x.at);
      case "planLog":
        // Two people changing the plan at once: both are told
        return trimLog(mergeRows((before ?? []) as unknown as Row[], (after ?? []) as unknown as Row[], (theirs ?? []) as unknown as Row[]) as unknown as PlanChange[]);
      case "pay": {
        const [b, a, t] = [before, after, theirs] as (Pay | null | undefined)[];
        if (!b || !a || !t) return after;
        // Amounts, own prices and payment records are kept per person and per payment: two people's edits both stay
        const each = <K extends "own" | "records" | "tallied">(k: K) => (a[k] || t[k] ? { [k]: mergeFields(b[k] ?? {}, a[k] ?? {}, t[k] ?? {}) } : {});
        return { ...mergeFields(b, a, t), paid: mergeFields(b.paid, a.paid, t.paid), ...each("own"), ...each("records"), ...each("tallied") };
      }
      case "rollCall":
        // Two leaders ticking names in the same head count; a new head count replaces the old one (lib/groups/sync.ts)
        return mergeRollCall(before as Roll | null | undefined, after as Roll | null | undefined, theirs as Roll | null | undefined);
      case "groups":
        return theirs && after ? mergeGroups((before ?? []) as SubGroup[], after as SubGroup[], theirs as SubGroup[]) : after;
      case "agency": {
        const [b, a, t] = [before, after, theirs] as (Agency | null | undefined)[];
        if (!b || !a || !t) return after;
        return { ...mergeFields(b, a, t), ...(a.leaders || t.leaders ? { leaders: mergeSet(b.leaders ?? [], a.leaders ?? [], t.leaders ?? []) } : {}) };
      }
      default:
        return after;
    }
  })();
  return out as Trip[K];
}

/** What one person changed: only the fields they touched, as they were and as they made them. */
export interface TripChange {
  before: Partial<Trip>;
  after: Partial<Trip>;
}

/** The fields to write for `change`, on top of the trip as it is on the server now. */
export function applyChange(change: TripChange, theirs: Trip): Partial<Trip> {
  const out: Partial<Trip> = {};
  for (const k of Object.keys(change.after) as (keyof Trip)[]) {
    (out as Obj)[k] = mergeField(k, change.before[k], change.after[k], theirs[k]);
  }
  return out;
}

/**
 * Two changes in a row as one, from where the first started to where the second ended. null when the
 * trip changed in between (someone else's edit arrived): then they stay two changes, or a stop
 * of theirs that I deleted would come back.
 */
export function joinChanges(first: TripChange, second: TripChange): TripChange | null {
  for (const k of Object.keys(second.after) as (keyof Trip)[]) if (k in first.after && !same(first.after[k], second.before[k])) return null;
  return { before: { ...second.before, ...first.before }, after: { ...first.after, ...second.after } };
}

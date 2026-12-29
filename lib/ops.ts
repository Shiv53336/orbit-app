"use client";

import { daysInFront, MAX_TRIP_DAYS, sortStops, spanDays } from "./dates";
import { forgetBlobUrl } from "./hooks";
import { same } from "./merge";
import { photosForNewDates } from "./photoDay";
import { withTimes } from "./reorder";
import { repo } from "./repo";
import { AUTO_TITLE, autoTitle } from "./planText";
import type { TripPatch } from "./repo/types";
import { readJSON, writeJSON } from "./storage";
import type { Booking, CollectionMap, CollectionName, Day, Expense, Photo, Stop, Trip, TripDoc } from "./types";
import { isSkipped, PUT_BACK } from "./skipped";

/** Writes that touch more than one record, kept in one place so every screen does them the same way. */

export function dayOfStop(trip: Pick<Trip, "days">, stopId: string | null): number | null {
  if (!stopId) return null;
  const i = trip.days.findIndex((d) => d.stops.some((s) => s.id === stopId));
  return i >= 0 ? i + 1 : null;
}

/** Where a stop is on the trip: its day (1 = the first) and the stop itself, or null when it is not there */
export function findStop(trip: Pick<Trip, "days">, stopId: string): { day: number; stop: Stop } | null {
  const day = dayOfStop(trip, stopId);
  return day ? { day, stop: trip.days[day - 1].stops.find((s) => s.id === stopId)! } : null;
}

/** The days with `stop` on `day` exactly as given, and nowhere else. An undo uses this: withStop below keeps newer timing. */
export function putStop(days: Day[], day: number, stop: Stop): Day[] {
  return days.map((d, i) => {
    const others = d.stops.filter((s) => s.id !== stop.id);
    if (i !== day - 1) return others.length === d.stops.length ? d : { ...d, stops: others };
    return { ...d, stops: sortStops([...others, stop]) };
  });
}

/** The days with `stop` placed on `day`: added, updated in place, or moved there from another day. */
export function withStop(days: Day[], day: number, stop: Stop): Day[] {
  // The stop form rebuilds a stop from its fields; what it does not mention is carried over: places the leader added
  // near it (lib/nearby), and its timing and road route (lib/routing). null or [] clears one.
  const before = days.flatMap((d) => d.stops).find((s) => s.id === stop.id);
  if (before) {
    const kept: Partial<Stop> = {};
    if (stop.near === undefined && before.near?.length) kept.near = before.near;
    if (stop.stayMin === undefined && before.stayMin != null) kept.stayMin = before.stayMin;
    if (stop.fixedTime === undefined && before.fixedTime !== undefined) kept.fixedTime = before.fixedTime;
    if (stop.leg === undefined && before.leg) kept.leg = before.leg;
    // Still waiting for its pin (lib/import/latePins.ts), unless it now has one or was renamed
    if (stop.pinQuery === undefined && before.pinQuery && !stop.coords && stop.place === before.place) kept.pinQuery = before.pinQuery;
    // The search's own pin stays marked as such, on the same stop in the same place
    if (stop.pin === undefined && before.pin && stop.place === before.place && stop.coords?.lat === before.coords?.lat && stop.coords?.lng === before.coords?.lng) kept.pin = before.pin;
    if (stop.legTime === undefined && before.legTime) kept.legTime = before.legTime;
    if (stop.road === undefined && before.road) kept.road = before.road;
    if (Object.keys(kept).length) stop = { ...stop, ...kept };
  }
  return putStop(days, day, stop);
}

/** The trip's days at a new length: kept from the start, with empty days added at the end. */
export function resizeDays(days: Day[], n: number): Day[] {
  if (n <= days.length) return days.slice(0, n);
  return [...days, ...Array.from({ length: n - days.length }, (_, i) => ({ title: autoTitle(days.length + i + 1), stops: [] }))];
}

/** True when a day after `n` still has stops, photos, expenses or docs, so the trip can't be cut to `n` days. */
export function daysInUse(trip: Pick<Trip, "days">, n: number, refs: { photos: Photo[]; expenses: Expense[]; docs: TripDoc[] }): boolean {
  return (
    trip.days.slice(n).some((d) => d.stops.length > 0) ||
    refs.photos.some((p) => (p.day ?? 0) > n) ||
    refs.expenses.some((x) => (x.day ?? 0) > n) ||
    refs.docs.some((d) => (d.day ?? 0) > n)
  );
}

/** Why a trip can't be cut to `n` days, or null when it can. */
export function shrinkBlocker(trip: Pick<Trip, "days">, n: number, refs: { photos: Photo[]; expenses: Expense[]; docs: TripDoc[] }): string | null {
  if (n >= trip.days.length || !daysInUse(trip, n, refs)) return null;
  const range = n + 1 === trip.days.length ? `Day ${n + 1}` : `Days ${n + 1}–${trip.days.length}`;
  return `${range} still ${n + 1 === trip.days.length ? "has" : "have"} stops, photos, expenses or docs. Move them first.`;
}

/** The plan with `front` days put before it (or taken off its beginning), at `n` days in all */
export function shiftDays(days: Day[], front: number, n: number): Day[] {
  const empty = Array.from({ length: Math.max(0, front) }, () => ({ title: AUTO, stops: [] as Stop[] }));
  // Names nobody wrote say the number of the day: they are given again
  const at = [...empty, ...days.slice(Math.max(0, -front))].map((d, i) => (d.title === AUTO || AUTO_TITLE.test(d.title) ? { ...d, title: autoTitle(i + 1) } : d));
  return resizeDays(at, n);
}
const AUTO = autoTitle(0);

/** Why the first `n` days can't be taken off, or null when they can. */
export function frontBlocker(trip: Pick<Trip, "days">, n: number, refs: { photos: Photo[]; expenses: Expense[]; docs: TripDoc[] }): string | null {
  const gone = (day: number | null | undefined) => !!day && day <= n;
  if (!trip.days.slice(0, n).some((d) => d.stops.length > 0) && ![...refs.photos, ...refs.expenses, ...refs.docs].some((x) => gone(x.day))) return null;
  return `${n === 1 ? "Day 1 still has" : `Days 1–${n} still have`} stops, photos, expenses or docs. Move them first.`;
}

/** Everything on the trip record that names a day by its number, `front` days further on. */
function shiftedRecord(trip: Trip, front: number, n: number): TripPatch {
  const on = (day: number) => day + front;
  const there = (day: number) => on(day) >= 1 && on(day) <= n;
  const places = (trip.destinations ?? []).map((d, i) => ({ ...d, fromDay: i ? Math.max(1, on(d.fromDay)) : 1, toDay: Math.min(n, on(d.toDay)) })).filter((d) => d.toDay >= d.fromDay);
  if (places.length) places[places.length - 1].toDay = n;
  return {
    ...(trip.destinations?.length ? { destinations: places } : {}),
    ...(trip.meetingPoints?.length ? { meetingPoints: trip.meetingPoints.filter((p) => there(p.day)).map((p) => ({ ...p, day: on(p.day) })) } : {}),
    ...(trip.lastShift ? { lastShift: there(trip.lastShift.day) ? { ...trip.lastShift, day: on(trip.lastShift.day) } : null } : {}),
  };
}

/** Moves the trip to new dates; returns why not (days that still hold things) instead of cutting them. */
export async function setTripDates(trip: Trip, start: string, end: string, refs: { photos: Photo[]; expenses: Expense[]; docs: TripDoc[] }): Promise<string | null> {
  const n = Math.min(MAX_TRIP_DAYS, spanDays(start, end));
  const front = daysInFront(trip, start, end);
  if (front) return shiftDates(trip, start, n, front, refs);
  const refused = shrinkBlocker(trip, n, refs);
  if (refused) return refused;
  const days = resizeDays(trip.days, n);
  await repo().updateTrip(trip.id, { startDate: start, days }, trip);
  // The photos go with their dates (a photo of Monday stood under Sunday when the trip began a day earlier)
  for (const { id, ...to } of photosForNewDates(trip, { startDate: start, days }, refs.photos)) await repo().update(trip.id, "photos", id, to).catch(() => undefined);
  return null;
}

/** New dates that add days at the start of the trip or take some off: every date keeps what stands on it. */
async function shiftDates(trip: Trip, start: string, n: number, front: number, refs: { photos: Photo[]; expenses: Expense[]; docs: TripDoc[] }): Promise<string | null> {
  const refused = (front < 0 ? frontBlocker(trip, -front, refs) : null) ?? shrinkBlocker(trip, n - front, refs);
  if (refused) return refused;
  const days = shiftDays(trip.days, front, n);
  const [bookings, lines] = await Promise.all([current(trip.id, "bookings"), current(trip.id, "checklist")]);
  await repo().updateTrip(trip.id, { startDate: start, days, ...shiftedRecord(trip, front, n) }, trip);
  // What is kept beside the trip names its day by number too. A photo of a day the trip did not have yet finds it by its date.
  const newDay = new Map(photosForNewDates(trip, { startDate: start, days }, refs.photos.filter((p) => p.day === null)).map(({ id, ...to }) => [id, to]));
  const on = (day: number) => (day + front >= 1 ? day + front : null);
  const move = <K extends "photos" | "expenses" | "docs" | "bookings" | "checklist">(name: K, list: { id: string; day?: number | null }[]) =>
    list.flatMap((x) => (x.day ? [repo().update(trip.id, name, x.id, { day: on(x.day) } as Partial<CollectionMap[K]>).catch(() => undefined)] : []));
  await Promise.all([
    ...refs.photos.flatMap((p) => (newDay.has(p.id) ? [repo().update(trip.id, "photos", p.id, newDay.get(p.id)!).catch(() => undefined)] : [])),
    ...move("photos", refs.photos),
    ...move("expenses", refs.expenses),
    ...move("docs", refs.docs),
    ...move("bookings", bookings ?? []),
    ...move("checklist", lines ?? []),
  ]);
  return null;
}

/**
 * The trip as last saved, for a write that starts from a copy some screen has been showing. That copy can be older
 * than what was saved meanwhile (a second tick while the ticket tears, someone else's change), and writing from it
 * would take those back.
 */
const latest = async (trip: Trip): Promise<Trip> => (await currentTrip(trip.id)) ?? trip;

export async function saveStop(trip: Trip, day: number, stop: Stop) {
  const now = await latest(trip);
  await repo().updateTrip(now.id, { days: withStop(now.days, day, stop) }, now);
}

export async function patchStop(trip: Trip, stopId: string, change: Partial<Stop>) {
  // Ticked or unticked by hand, a stop is not a skipped one any more (lib/skipped.ts)
  const patch: Partial<Stop> = "done" in change && !("skipped" in change) ? { ...change, skipped: undefined } : change;
  const now = await latest(trip);
  const days = now.days.map((d) => (d.stops.some((s) => s.id === stopId) ? { ...d, stops: d.stops.map((s) => (s.id === stopId ? { ...s, ...patch } : s)) } : d));
  await repo().updateTrip(now.id, { days }, now);
}

type StopUndo = () => Promise<void>;

/** Moves a stop's tickets to `day` with it; returns the way back, each to the day it had. */
async function moveDocs(tripId: string, stopId: string, day: number, docs: TripDoc[]): Promise<StopUndo> {
  const moved = docs.filter((d) => d.stopId === stopId && d.day !== day);
  for (const d of moved) await repo().update(tripId, "docs", d.id, { day });
  return async () => {
    const now = await currentDocs(tripId);
    for (const d of moved) if (stillSo(now, d.id, { stopId, day })) await repo().update(tripId, "docs", d.id, { day: d.day ?? null });
  };
}

/** The trip's documents as they are now, or null when they can't be read */
export const currentDocs = (tripId: string): Promise<TripDoc[] | null> => current(tripId, "docs");

/** One of the trip's lists as it is now */
function current<K extends CollectionName>(tripId: string, name: K): Promise<CollectionMap[K][] | null> {
  return new Promise((resolve) => {
    let off: (() => void) | null = null;
    let settled = false;
    off = repo().listen(tripId, name, (list) => {
      if (settled) return;
      settled = true;
      resolve(list);
      queueMicrotask(() => off?.());
    });
    if (settled) off();
  });
}

/** False when someone has changed one of these on the document since; one that isn't in the list yet is taken as unchanged. */
export function stillSo(docs: TripDoc[] | null, id: string, was: Partial<TripDoc>): boolean {
  const d = docs?.find((x) => x.id === id);
  return !d || (Object.keys(was) as (keyof TripDoc)[]).every((k) => (d[k] ?? null) === (was[k] ?? null));
}

/** Of the fields an undo puts back, those that still have the value the change gave them: what someone has typed since is theirs. */
const stillOurs = (cur: Stop, set: Partial<Stop>, before: Partial<Stop>): Partial<Stop> =>
  Object.fromEntries((Object.keys(before) as (keyof Stop)[]).filter((k) => same(cur[k], set[k])).map((k) => [k, before[k]])) as Partial<Stop>;

/** The values `patch` replaces on `stop`, to put back later. A field the stop did not have comes back as undefined, which takes it off again. */
const replaced = (stop: Stop, patch: Partial<Stop>): Partial<Stop> => Object.fromEntries((Object.keys(patch) as (keyof Stop)[]).map((k) => [k, stop[k]])) as Partial<Stop>;

/**
 * Changes some fields of a stop, and its day when `toDay` is given, on the trip as it is now. `shown` is the stop as
 * the page had it: it is put back if someone removed it meanwhile, so what was typed is not lost. Returns the undo,
 * which puts back these fields and this day and nothing else, each only while it is still as this change left it.
 */
export async function editStop(tripId: string, shown: Stop, fromDay: number, patch: Partial<Stop>, toDay: number | null, docs: TripDoc[]): Promise<StopUndo> {
  const trip = await currentTrip(tripId);
  if (!trip) throw new Error("This trip isn't here any more.");
  const at = findStop(trip, shown.id) ?? { day: Math.min(fromDay, trip.days.length), stop: shown };
  // A day that was taken off the trip meanwhile can't hold it
  const day = toDay && trip.days[toDay - 1] ? toDay : at.day;
  await repo().updateTrip(tripId, { days: putStop(trip.days, day, { ...at.stop, ...patch }) }, trip);
  const docsBack = day === at.day ? null : await moveDocs(tripId, shown.id, day, docs);
  const before = replaced(at.stop, patch);
  return async () => {
    const now = await currentTrip(tripId);
    const cur = now && findStop(now, shown.id);
    if (!now || !cur) return;
    const goesBack = day !== at.day && cur.day === day && !!now.days[at.day - 1];
    await repo().updateTrip(tripId, { days: putStop(now.days, goesBack ? at.day : cur.day, { ...cur.stop, ...stillOurs(cur.stop, patch, before) }) }, now);
    if (goesBack) await docsBack?.();
  };
}

/** Removes a stop and unhooks everything that pointed at it (tickets, photos, expenses and bookings keep their day). */
export async function deleteStop(trip: Trip, stopId: string, refs: { docs: TripDoc[]; photos: Photo[]; expenses: Expense[]; bookings: Booking[] }) {
  const now = await latest(trip);
  await repo().updateTrip(now.id, { days: now.days.map((d) => (d.stops.some((s) => s.id === stopId) ? { ...d, stops: d.stops.filter((s) => s.id !== stopId) } : d)) }, now);
  for (const d of refs.docs) if (d.stopId === stopId) await repo().update(trip.id, "docs", d.id, { stopId: null });
  for (const p of refs.photos) if (p.stopId === stopId) await repo().update(trip.id, "photos", p.id, { stopId: null });
  for (const e of refs.expenses) if (e.stopId === stopId) await repo().update(trip.id, "expenses", e.id, { stopId: null });
  for (const b of refs.bookings) if (b.stopId === stopId) await repo().update(trip.id, "bookings", b.id, { stopId: null, day: dayOfStop(now, stopId) ?? b.day ?? null });
}

/** Undo for several stops added at once: they go again, wherever they are by now. */
export async function dropStops(tripId: string, ids: string[]) {
  const now = await currentTrip(tripId);
  if (!now) return;
  const gone = new Set(ids);
  await repo().updateTrip(tripId, { days: now.days.map((d) => (d.stops.some((s) => gone.has(s.id)) ? { ...d, stops: d.stops.filter((s) => !gone.has(s.id)) } : d)) }, now);
}

export async function linkDoc(trip: Trip, doc: TripDoc, stopId: string | null) {
  await repo().update(trip.id, "docs", doc.id, { stopId, day: stopId ? dayOfStop(trip, stopId) : null });
}

/** How long a removed record can be put back (the Undo toast stays this long). */
export const UNDO_MS = 5000;

/** File deletions waiting for their Undo to expire; done at once if the app is closed. */
const pendingPurges = new Set<() => Promise<void>>();
if (typeof window !== "undefined") window.addEventListener("pagehide", () => pendingPurges.forEach((p) => void p()));

/** Files of removed records, kept on the phone until they are deleted: Android can close the app with no warning at all */
const PURGE_KEY = "orbit.v1.purges";
const purgeList = () => readJSON<{ key: string; at: number }[]>(PURGE_KEY, []);
const purgeNote = (keys: string[], wait: boolean) => {
  const rest = purgeList().filter((x) => !keys.includes(x.key));
  writeJSON(PURGE_KEY, wait ? [...rest, ...keys.map((key) => ({ key, at: Date.now() }))] : rest);
};

/** All at once: as the page goes away, only what starts before the first wait still happens */
const deleteBlobs = (keys: string[]) =>
  Promise.all(
    keys.map((key) =>
      repo()
        .deleteBlob(key)
        .catch(() => undefined)
        .then(() => forgetBlobUrl(key)),
    ),
  );

/** Deletes the files of records removed just before Orbit closed. Called once Orbit is open and someone is signed in. */
export function resumePurges(): void {
  for (const { key, at } of purgeList()) {
    // Its Undo may still be on the screen of another tab, which takes it off the list
    const wait = Math.min(UNDO_MS * 2, Math.max(0, at + UNDO_MS * 2 - Date.now()));
    setTimeout(() => {
      if (!purgeList().some((x) => x.key === key)) return;
      void deleteBlobs([key]).then(() => purgeNote([key], false));
    }, wait);
  }
}

/**
 * Removes a record at once and returns `undo`. Its files are deleted only after the Undo
 * window, so undo brings back the record, its links (`relink`) and its file.
 */
export async function removeWithUndo<K extends CollectionName>(
  tripId: string,
  name: K,
  item: CollectionMap[K],
  opts: { blobs?: string[]; unlink?: () => Promise<void>; relink?: () => Promise<void>; /** Another way to put the record back */ restore?: () => Promise<void> } = {},
): Promise<() => Promise<void>> {
  const blobs = opts.blobs ?? [];
  await opts.unlink?.();
  await repo().remove(tripId, name, item.id);
  if (blobs.length) purgeNote(blobs, true);
  let settled = false;
  const purge = async () => {
    if (settled) return;
    settled = true;
    pendingPurges.delete(purge);
    await deleteBlobs(blobs);
    if (blobs.length) purgeNote(blobs, false);
  };
  pendingPurges.add(purge);
  setTimeout(() => void purge(), UNDO_MS + 1500);
  return async () => {
    if (settled) return;
    settled = true;
    pendingPurges.delete(purge);
    if (blobs.length) purgeNote(blobs, false);
    await (opts.restore ? opts.restore() : repo().add(tripId, name, item));
    await opts.relink?.();
  };
}

/** Deletes files once the Undo window is over (or when the app closes), if `still` says they are no longer used. */
export function purgeLater(blobs: string[], still: () => Promise<boolean> = async () => true): void {
  if (!blobs.length) return;
  let done = false;
  const purge = async () => {
    if (done) return;
    done = true;
    pendingPurges.delete(purge);
    if (!(await still())) return;
    await deleteBlobs(blobs);
  };
  pendingPurges.add(purge);
  setTimeout(() => void purge(), UNDO_MS + 1500);
}

/** Removes a Vault document (and its file after the Undo window); bookings that pointed at it let go. */
export function deleteDoc(trip: Trip, doc: TripDoc, bookings: Booking[]) {
  const linked = bookings.filter((b) => b.docId === doc.id).map((b) => b.id);
  return removeWithUndo(trip.id, "docs", doc, {
    blobs: doc.file ? [doc.file.blobKey] : [],
    // Best effort: on an agency trip the bookings are the agency's, and a client removing their own document can't touch them
    unlink: async () => {
      for (const id of linked) await repo().update(trip.id, "bookings", id, { docId: null }).catch(() => undefined);
    },
    relink: async () => {
      for (const id of linked) await repo().update(trip.id, "bookings", id, { docId: doc.id }).catch(() => undefined);
    },
  });
}

export function deleteExpense(trip: Trip, e: Expense) {
  return removeWithUndo(trip.id, "expenses", e, { blobs: e.receipt ? [e.receipt.blobKey] : [] });
}

/** The trip as it is right now (one read of the live listener): undo must not write back a stale copy. */
export function currentTrip(tripId: string): Promise<Trip | null> {
  return new Promise((resolve) => {
    let settled = false;
    let off: (() => void) | null = null;
    off = repo().listenTrip(tripId, (t) => {
      if (settled) return;
      settled = true;
      resolve(t);
      queueMicrotask(() => off?.());
    });
    if (settled) off();
  });
}

/** What pointed at a stop, so a deleted stop can be put back with its links. */
export interface StopLinks {
  docs: string[];
  photos: string[];
  expenses: string[];
  bookings: string[];
}

export function linksOf(stopId: string, refs: { docs: TripDoc[]; photos: Photo[]; expenses: Expense[]; bookings: Booking[] }): StopLinks {
  return {
    docs: refs.docs.filter((d) => d.stopId === stopId).map((d) => d.id),
    photos: refs.photos.filter((p) => p.stopId === stopId).map((p) => p.id),
    expenses: refs.expenses.filter((e) => e.stopId === stopId).map((e) => e.id),
    bookings: refs.bookings.filter((b) => b.stopId === stopId).map((b) => b.id),
  };
}

/** Undo for deleteStop: the stop back on its day, and its tickets, photos, expenses and bookings linked again. */
export async function restoreStop(tripId: string, day: number, stop: Stop, links: StopLinks) {
  const trip = await currentTrip(tripId);
  if (!trip || !trip.days[day - 1]) return;
  await saveStop(trip, day, stop);
  // Their day was never touched, so only the link comes back, unless the ticket has gone to another stop since
  const docs = links.docs.length ? await currentDocs(tripId) : null;
  for (const id of links.docs) if (stillSo(docs, id, { stopId: null })) await repo().update(tripId, "docs", id, { stopId: stop.id });
  for (const id of links.photos) await repo().update(tripId, "photos", id, { stopId: stop.id });
  for (const id of links.expenses) await repo().update(tripId, "expenses", id, { stopId: stop.id });
  for (const id of links.bookings) await repo().update(tripId, "bookings", id, { stopId: stop.id });
}

/**
 * Moves a stop to another day at the same time, and its tickets with it. A typed way on that names its next stop
 * stays (it counts for nothing while another stop follows, and again when the old one does); one from before that
 * can't tell, so it goes. Returns the undo: the day, the typed km and minutes, and each ticket's own day.
 */
export async function moveStopToDay(tripId: string, stopId: string, toDay: number, docs: TripDoc[]): Promise<StopUndo> {
  const trip = await currentTrip(tripId);
  const at = trip && findStop(trip, stopId);
  if (!trip || !at || !trip.days[toDay - 1] || at.day === toDay) return async () => undefined;
  // Skipped today and moved to tomorrow: it is planned again
  const patch: Partial<Stop> = isSkipped(at.stop) ? { ...PUT_BACK } : {};
  if (at.stop.legOverride && !at.stop.legOverride.toStopId) patch.legOverride = null;
  if (at.stop.legTime && !at.stop.legTime.toStopId) patch.legTime = null;
  return editStop(tripId, at.stop, at.day, patch, toDay, docs);
}

/**
 * Gives stops of one day new times (a new order, Running late), with anything else that belongs to the same change in
 * `also`. Returns the undo: each stop's own time, and the typed way on a new order made it let go of. A stop someone
 * has given another time since keeps that one.
 */
export async function setTimes(tripId: string, day: number, times: Record<string, string>, also: TripPatch = {}): Promise<StopUndo> {
  const trip = await currentTrip(tripId);
  if (!trip) throw new Error("This trip isn't here any more.");
  const days = withTimes(trip.days, day, times);
  const before = new Map<string, { set: Partial<Stop>; was: Partial<Stop> }>();
  trip.days[day - 1]?.stops.forEach((s, i) => {
    const n = days[day - 1].stops[i];
    if (n !== s) before.set(s.id, { set: n, was: n.legOverride === s.legOverride ? { time: s.time } : { time: s.time, legOverride: s.legOverride } });
  });
  await repo().updateTrip(tripId, { ...also, days }, trip);
  return async () => {
    const now = await currentTrip(tripId);
    const back = (s: Stop) => {
      const b = before.get(s.id);
      return b ? { ...s, ...stillOurs(s, b.set, b.was) } : s;
    };
    if (now) await repo().updateTrip(tripId, { days: now.days.map((d) => (d.stops.some((s) => before.has(s.id)) ? { ...d, stops: sortStops(d.stops.map(back)) } : d)) }, now);
  };
}

/** Undo for several changes, the last one first, each on the trip as the one before left it. */
export const undoAll = (list: StopUndo[]): StopUndo => async () => {
  for (const undo of [...list].reverse()) await undo();
};

/** Sets one stop's fields on the trip as it is now. */
export async function patchStopNow(tripId: string, stopId: string, patch: Partial<Stop>) {
  const trip = await currentTrip(tripId);
  if (trip) await patchStop(trip, stopId, patch);
}

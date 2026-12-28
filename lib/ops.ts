"use client";

import { MAX_TRIP_DAYS, sortStops, spanDays } from "./dates";
import { forgetBlobUrl } from "./hooks";
import { repo } from "./repo";
import type { Booking, CollectionMap, CollectionName, Day, Expense, Photo, Stop, Trip, TripDoc } from "./types";

/** Writes that touch more than one record, kept in one place so every screen does them the same way. */

export function dayOfStop(trip: Pick<Trip, "days">, stopId: string | null): number | null {
  if (!stopId) return null;
  const i = trip.days.findIndex((d) => d.stops.some((s) => s.id === stopId));
  return i >= 0 ? i + 1 : null;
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
    if (stop.legTime === undefined && before.legTime) kept.legTime = before.legTime;
    if (stop.road === undefined && before.road) kept.road = before.road;
    if (Object.keys(kept).length) stop = { ...stop, ...kept };
  }
  return days.map((d, i) => {
    const others = d.stops.filter((s) => s.id !== stop.id);
    if (i !== day - 1) return others.length === d.stops.length ? d : { ...d, stops: others };
    return { ...d, stops: sortStops([...others, stop]) };
  });
}

/** The trip's days at a new length: kept from the start, with empty days added at the end. */
export function resizeDays(days: Day[], n: number): Day[] {
  if (n <= days.length) return days.slice(0, n);
  return [...days, ...Array.from({ length: n - days.length }, (_, i) => ({ title: `Day ${days.length + i + 1} Highlights`, stops: [] }))];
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

/** Moves the trip to new dates; returns why not (days that still hold things) instead of cutting them. */
export async function setTripDates(trip: Trip, start: string, end: string, refs: { photos: Photo[]; expenses: Expense[]; docs: TripDoc[] }): Promise<string | null> {
  const n = Math.min(MAX_TRIP_DAYS, spanDays(start, end));
  const refused = shrinkBlocker(trip, n, refs);
  if (refused) return refused;
  await repo().updateTrip(trip.id, { startDate: start, days: resizeDays(trip.days, n) }, trip);
  return null;
}

export async function saveStop(trip: Trip, day: number, stop: Stop) {
  await repo().updateTrip(trip.id, { days: withStop(trip.days, day, stop) }, trip);
}

export async function patchStop(trip: Trip, stopId: string, patch: Partial<Stop>) {
  const days = trip.days.map((d) => (d.stops.some((s) => s.id === stopId) ? { ...d, stops: d.stops.map((s) => (s.id === stopId ? { ...s, ...patch } : s)) } : d));
  await repo().updateTrip(trip.id, { days }, trip);
}

/** Removes a stop and unhooks everything that pointed at it (tickets, photos, expenses and bookings keep their day). */
export async function deleteStop(trip: Trip, stopId: string, refs: { docs: TripDoc[]; photos: Photo[]; expenses: Expense[]; bookings: Booking[] }) {
  await repo().updateTrip(trip.id, { days: trip.days.map((d) => ({ ...d, stops: d.stops.filter((s) => s.id !== stopId) })) }, trip);
  for (const d of refs.docs) if (d.stopId === stopId) await repo().update(trip.id, "docs", d.id, { stopId: null });
  for (const p of refs.photos) if (p.stopId === stopId) await repo().update(trip.id, "photos", p.id, { stopId: null });
  for (const e of refs.expenses) if (e.stopId === stopId) await repo().update(trip.id, "expenses", e.id, { stopId: null });
  for (const b of refs.bookings) if (b.stopId === stopId) await repo().update(trip.id, "bookings", b.id, { stopId: null });
}

export async function linkDoc(trip: Trip, doc: TripDoc, stopId: string | null) {
  await repo().update(trip.id, "docs", doc.id, { stopId, day: stopId ? dayOfStop(trip, stopId) : null });
}

/** How long a removed record can be put back (the Undo toast stays this long). */
export const UNDO_MS = 5000;

/** File deletions waiting for their Undo to expire; done at once if the app is closed. */
const pendingPurges = new Set<() => Promise<void>>();
if (typeof window !== "undefined") window.addEventListener("pagehide", () => pendingPurges.forEach((p) => void p()));

/**
 * Removes a record at once and returns `undo`. Its files are deleted only after the Undo
 * window, so undo brings back the record, its links (`relink`) and its file.
 */
export async function removeWithUndo<K extends CollectionName>(
  tripId: string,
  name: K,
  item: CollectionMap[K],
  opts: { blobs?: string[]; unlink?: () => Promise<void>; relink?: () => Promise<void> } = {},
): Promise<() => Promise<void>> {
  await opts.unlink?.();
  await repo().remove(tripId, name, item.id);
  let settled = false;
  const purge = async () => {
    if (settled) return;
    settled = true;
    pendingPurges.delete(purge);
    for (const key of opts.blobs ?? []) {
      await repo()
        .deleteBlob(key)
        .catch(() => undefined);
      forgetBlobUrl(key);
    }
  };
  pendingPurges.add(purge);
  setTimeout(() => void purge(), UNDO_MS + 1500);
  return async () => {
    if (settled) return;
    settled = true;
    pendingPurges.delete(purge);
    await repo().add(tripId, name, item);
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
    for (const key of blobs) {
      await repo()
        .deleteBlob(key)
        .catch(() => undefined);
      forgetBlobUrl(key);
    }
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
  for (const id of links.docs) await repo().update(tripId, "docs", id, { stopId: stop.id, day });
  for (const id of links.photos) await repo().update(tripId, "photos", id, { stopId: stop.id });
  for (const id of links.expenses) await repo().update(tripId, "expenses", id, { stopId: stop.id });
  for (const id of links.bookings) await repo().update(tripId, "bookings", id, { stopId: stop.id });
}

/**
 * Moves a stop to another day at the same time. A typed drive time is dropped (the next stop is a
 * different one there) and its tickets follow it to the new day.
 */
export async function moveStopToDay(tripId: string, stopId: string, toDay: number, docs: TripDoc[]) {
  const trip = await currentTrip(tripId);
  const stop = trip?.days.flatMap((d) => d.stops).find((s) => s.id === stopId);
  if (!trip || !stop || !trip.days[toDay - 1]) return;
  await saveStop(trip, toDay, { ...stop, legOverride: null });
  for (const d of docs) if (d.stopId === stopId) await repo().update(tripId, "docs", d.id, { day: toDay });
}

/** Sets one stop's fields on the trip as it is now. */
export async function patchStopNow(tripId: string, stopId: string, patch: Partial<Stop>) {
  const trip = await currentTrip(tripId);
  if (trip) await patchStop(trip, stopId, patch);
}

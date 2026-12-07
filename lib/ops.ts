"use client";

import { MAX_TRIP_DAYS, sortStops, spanDays } from "./dates";
import { forgetBlobUrl } from "./hooks";
import { repo } from "./repo";
import type { Booking, Day, Expense, Photo, Stop, Trip, TripDoc } from "./types";

/** Writes that touch more than one record, kept in one place so every screen does them the same way. */

export function dayOfStop(trip: Pick<Trip, "days">, stopId: string | null): number | null {
  if (!stopId) return null;
  const i = trip.days.findIndex((d) => d.stops.some((s) => s.id === stopId));
  return i >= 0 ? i + 1 : null;
}

/** The days with `stop` placed on `day`: added, updated in place, or moved there from another day. */
export function withStop(days: Day[], day: number, stop: Stop): Day[] {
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
  await repo().updateTrip(trip.id, { startDate: start, days: resizeDays(trip.days, n) });
  return null;
}

export async function saveStop(trip: Trip, day: number, stop: Stop) {
  await repo().updateTrip(trip.id, { days: withStop(trip.days, day, stop) });
}

export async function patchStop(trip: Trip, stopId: string, patch: Partial<Stop>) {
  const days = trip.days.map((d) => (d.stops.some((s) => s.id === stopId) ? { ...d, stops: d.stops.map((s) => (s.id === stopId ? { ...s, ...patch } : s)) } : d));
  await repo().updateTrip(trip.id, { days });
}

/** Removes a stop and unhooks everything that pointed at it (tickets, photos, expenses and bookings keep their day). */
export async function deleteStop(trip: Trip, stopId: string, refs: { docs: TripDoc[]; photos: Photo[]; expenses: Expense[]; bookings: Booking[] }) {
  await repo().updateTrip(trip.id, { days: trip.days.map((d) => ({ ...d, stops: d.stops.filter((s) => s.id !== stopId) })) });
  for (const d of refs.docs) if (d.stopId === stopId) await repo().update(trip.id, "docs", d.id, { stopId: null });
  for (const p of refs.photos) if (p.stopId === stopId) await repo().update(trip.id, "photos", p.id, { stopId: null });
  for (const e of refs.expenses) if (e.stopId === stopId) await repo().update(trip.id, "expenses", e.id, { stopId: null });
  for (const b of refs.bookings) if (b.stopId === stopId) await repo().update(trip.id, "bookings", b.id, { stopId: null });
}

export async function linkDoc(trip: Trip, doc: TripDoc, stopId: string | null) {
  await repo().update(trip.id, "docs", doc.id, { stopId, day: stopId ? dayOfStop(trip, stopId) : null });
}

export async function deleteDoc(trip: Trip, doc: TripDoc, bookings: Booking[]) {
  await repo().remove(trip.id, "docs", doc.id);
  if (doc.file) {
    await repo().deleteBlob(doc.file.blobKey);
    forgetBlobUrl(doc.file.blobKey);
  }
  for (const b of bookings) if (b.docId === doc.id) await repo().update(trip.id, "bookings", b.id, { docId: null });
}

export async function deleteExpense(trip: Trip, e: Expense) {
  await repo().remove(trip.id, "expenses", e.id);
  if (e.receipt) {
    await repo().deleteBlob(e.receipt.blobKey);
    forgetBlobUrl(e.receipt.blobKey);
  }
}

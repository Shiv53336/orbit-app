"use client";

/**
 * What the ticket screens share: a ticket's day and time, who can open it now, sending the ones that were kept back,
 * and taking them out of the Vaults again.
 */
import { useMemo } from "react";
import { guests } from "@/lib/agency";
import { bookingStatus, statusPatch } from "@/lib/bookings";
import { dayDate, fmtTime, fmtWeekdayMonthDay } from "@/lib/dates";
import { MAX_ALERTS, alertsFor, ticketKind, type TicketSet } from "@/lib/groups/ticketSets";
import { memberNow } from "@/lib/money";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import type { Booking, BookingStatus, Member, Trip, TripDoc } from "@/lib/types";
import { people } from "./parts";

export const kindArt = (title: string) => `/art/tix-${ticketKind(title)}.jpg`;

interface When {
  /** To put the cards in the order of the trip; tickets for no stop come last */
  sort: string;
  /** "Fri 8 Jan, 4:30 PM", or "" for a ticket that is for no stop */
  text: string;
  day: string;
  place: string;
}

/** Where each stop stands in the plan, for a ticket's date and time */
export function useStopTimes(trip: Trip): (stopId: string | null) => When {
  const at = useMemo(() => {
    const m = new Map<string, When>();
    trip.days.forEach((d, i) => {
      const day = fmtWeekdayMonthDay(dayDate(trip, i + 1));
      d.stops.forEach((s) => m.set(s.id, { sort: `${String(i).padStart(3, "0")} ${s.time || "99"}`, day, text: s.time ? `${day}, ${fmtTime(s.time)}` : day, place: s.place }));
    });
    return m;
  }, [trip]);
  return (id) => (id && at.get(id)) || { sort: "999", text: "", day: "", place: "" };
}

/** Who a ticket is for. A group ticket is for every traveller, and the tour leaders see it too without being counted. */
export function readersOf(set: Pick<TicketSet, "who" | "for">, trip: Trip): Member[] {
  if (set.who === "all") return guests(trip);
  return trip.members.filter((m) => set.for.includes(m.id));
}

/** "3 travellers", or "3 people" when a tour leader is one of them */
export function readerWords(list: Member[], trip: Trip): string {
  const clients = new Set(guests(trip).map((m) => m.id));
  return list.every((m) => clients.has(m.id)) ? `${list.length} ${list.length === 1 ? "traveller" : "travellers"}` : people(list.length);
}

/**
 * Lets the travellers have tickets that only this person could see. Each one goes to the person it is for, or to
 * the whole group. It counts as added now: that is when the group gets it, and what their notification goes by.
 * Gives back an undo: the tickets leave the Vaults and are this person's alone again.
 */
export async function sendDocs(trip: Trip, docs: TripDoc[]): Promise<() => Promise<void>> {
  const out: TripDoc[] = [];
  const undo = async () => {
    for (const d of out) await repo().update(trip.id, "docs", d.id, { visibility: "private", createdAt: d.createdAt });
  };
  try {
    for (const [i, d] of docs.entries()) {
      // A ticket for one traveller names their account: the security rules let only them, and whoever runs the trip, read it
      const to = d.forMemberId ? memberNow(trip.members, d.forMemberId) : undefined;
      await repo().update(trip.id, "docs", d.id, { visibility: "shared", createdAt: Date.now() + i, ...(d.forMemberId ? { forMemberId: to?.id ?? d.forMemberId, forUid: to?.userId ?? null } : {}) });
      out.push(d);
    }
  } finally {
    tellAbout(trip, out);
  }
  return undo;
}

/** One notification for the group's files together, and one to each traveller who got a ticket of their own. */
export function tellAbout(trip: Trip, docs: TripDoc[]): void {
  const group = docs.filter((d) => !d.forMemberId);
  if (group.length) notifyTrip(trip.id, "doc", { id: group[0].id, count: group.length });
  for (const list of alertsFor(docs, trip.members).tell) notifyTrip(trip.id, "doc", { id: list[0].id, count: list.length });
}

/** Said before many personal tickets go out at once, or null: who gets no alert has the ticket all the same. */
export function quietNote(docs: Pick<TripDoc, "forMemberId">[], trip: Trip): string | null {
  const { quiet } = alertsFor(docs, trip.members);
  return quiet ? `${MAX_ALERTS} of them get an alert on their phone. The other ${quiet} ${quiet === 1 ? "has" : "have"} the ticket in Orbit too, but with no alert. Tell them it is there.` : null;
}

/** The booking a new ticket belongs to when none was named: one for the same stop that still waits for its ticket */
export const waitingBooking = (bookings: Booking[], stopId: string, category: TripDoc["category"]) => (stopId ? bookings.find((b) => b.stopId === stopId && !b.docId && b.category === category) : undefined);

/** As the trip has it now, read once */
function bookingNow(tripId: string, id: string): Promise<Booking | undefined> {
  return new Promise((resolve) => {
    let settled = false;
    let off: (() => void) | null = null;
    off = repo().listen(tripId, "bookings", (all) => {
      if (settled) return;
      settled = true;
      resolve(all.find((b) => b.id === id));
      queueMicrotask(() => off?.());
    });
    if (settled) off();
  });
}

/**
 * A booking whose tickets were just added: its first ticket, and where it stands now when the person said so (as in
 * trip/DocSheet.tsx). Gives back an undo that leaves alone whatever someone else changed on it since.
 */
export async function bookWith(tripId: string, booking: Booking, docId: string, mark: BookingStatus | null): Promise<() => Promise<void>> {
  const linked = !booking.docId;
  const was = bookingStatus(booking);
  if (linked || mark) await repo().update(tripId, "bookings", booking.id, { ...(linked ? { docId } : {}), ...(mark ? statusPatch(mark) : {}) });
  return async () => {
    const now = await bookingNow(tripId, booking.id);
    if (!now) return;
    const back = { ...(linked && now.docId === docId ? { docId: null } : {}), ...(mark && mark !== was && bookingStatus(now) === mark ? statusPatch(was) : {}) };
    if (Object.keys(back).length) await repo().update(tripId, "bookings", booking.id, back);
  };
}

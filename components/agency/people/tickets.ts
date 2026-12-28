"use client";

/** What the ticket screens share: a ticket's day and time, who can open it now, and sending one that was kept back. */
import { useMemo } from "react";
import { travellers } from "@/lib/agency";
import { dayDate, fmtTime, fmtWeekdayMonthDay } from "@/lib/dates";
import { ticketKind, type TicketSet } from "@/lib/groups/ticketSets";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import type { Member, Trip, TripDoc } from "@/lib/types";

/** The server takes about 40 of these in ten minutes from one phone; the ticket is in the Vault either way */
const MAX_PUSH = 30;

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

/** The travellers a ticket is for. A group ticket is for everyone on the list. */
export function readersOf(set: Pick<TicketSet, "who" | "for">, trip: Trip): Member[] {
  if (set.who === "all") return travellers(trip);
  return trip.members.filter((m) => set.for.includes(m.id));
}

/**
 * Lets the travellers have tickets that only this person could see. Each one goes to the person it is for, or to
 * the whole group. It counts as added now: that is when the group gets it, and what their notification goes by.
 */
export async function sendDocs(trip: Trip, docs: TripDoc[]): Promise<number> {
  let sent = 0;
  for (const d of docs) {
    // A ticket for one traveller names their account: the security rules let only them, and whoever runs the trip, read it
    const forUid = d.forMemberId ? (trip.members.find((m) => m.id === d.forMemberId)?.userId ?? null) : undefined;
    await repo().update(trip.id, "docs", d.id, { visibility: "shared", createdAt: Date.now() + sent, ...(d.forMemberId ? { forUid } : {}) });
    sent++;
  }
  tellAbout(trip, docs);
  return sent;
}

/** One notification for the group's files together, and one to each traveller who got a ticket of their own. */
export function tellAbout(trip: Trip, docs: TripDoc[]): void {
  const group = docs.filter((d) => !d.forMemberId);
  if (group.length) notifyTrip(trip.id, "doc", { id: group[0].id, count: group.length });
  const own = new Map<string, TripDoc[]>();
  for (const d of docs) if (d.forMemberId && trip.members.some((m) => m.id === d.forMemberId && m.userId)) own.set(d.forMemberId, [...(own.get(d.forMemberId) ?? []), d]);
  for (const list of [...own.values()].slice(0, MAX_PUSH)) notifyTrip(trip.id, "doc", { id: list[0].id, count: list.length });
}

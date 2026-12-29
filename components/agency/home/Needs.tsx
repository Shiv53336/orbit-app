"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { bookingTrips, homeNeeds, needLabel } from "@/lib/clientTrip";
import { useCollection } from "@/lib/hooks";
import { formatMoney } from "@/lib/money";
import { doToday, type DoToday } from "@/lib/people";
import { navigate } from "@/lib/router";
import type { Booking, Trip } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { PaperHead } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";

export const TODO_ICON: Record<DoToday["kind"], IconName> = { roll: "flag", book: "ticket", pay: "wallet", due: "wallet", ids: "idCard", join: "users" };

/** Opens the right tool on the trip a "Do today" line is about (the phone's list and the desk's both use it) */
export function openDoToday(d: Pick<DoToday, "trip" | "kind">) {
  // The booking is in the trip's bookings to make
  if (d.kind === "book") return navigate({ name: "trip", tripId: d.trip.id, tab: "todo" });
  patchTripUI(d.trip.id, { manageOpen: d.kind === "roll" ? "roll" : d.kind === "pay" || d.kind === "due" ? "pay" : d.kind === "ids" ? "ids" : "people" });
  navigate({ name: "trip", tripId: d.trip.id, tab: "manage" });
}

/** Watches one trip's bookings for the list below. Renders nothing. */
function TripBookings({ tripId, onItems }: { tripId: string; onItems: (tripId: string, items: Booking[]) => void }) {
  const items = useCollection(tripId, "bookings");
  useEffect(() => onItems(tripId, items), [tripId, items, onItems]);
  return null;
}

/** The bookings of these trips, by trip, and what has to be on the page to follow them. */
function useBookings(trips: Trip[]) {
  const [byTrip, setByTrip] = useState<Record<string, Booking[]>>({});
  const [report] = useState(() => (tripId: string, items: Booking[]) => setByTrip((m) => (m[tripId] === items ? m : { ...m, [tripId]: items })));
  const watch = trips.map((t) => <TripBookings key={t.id} tripId={t.id} onItems={report} />);
  return { byTrip, watch };
}

/**
 * What needs the agency today, for the phone's Home and the desk alike: money, IDs, invites and roll calls
 * (lib/people.ts doToday) and urgent bookings. `watch` has to be on the page: it follows the bookings.
 */
export function useNeeds(trips: Trip[], now: Date): { needs: DoToday[]; watch: ReactNode } {
  const watched = useMemo(() => bookingTrips(trips, now), [trips, now]);
  const { byTrip, watch } = useBookings(watched);
  const needs = useMemo(() => homeNeeds(doToday(trips, now, (n, t) => formatMoney(n, t.pay?.currency ?? "INR")), trips, byTrip, now), [trips, byTrip, now]);
  return { needs, watch };
}

const FIRST = 4;

/** What needs the agency today, across every trip. Each line opens the right tool on its trip. */
export function Needs({ list }: { list: DoToday[] }) {
  const [all, setAll] = useState(false);
  if (!list.length)
    return (
      <p className="ah-calm">
        <Icon name="check" className="w-5 h-5 shrink-0" strokeWidth={2.8} />
        Nothing needs you right now
      </p>
    );
  return (
    <section aria-labelledby="ah-needs" className="pp-blk">
      <PaperHead id="ah-needs" title="Needs you today" side={`${list.length} thing${list.length === 1 ? "" : "s"}`} />
      <ul className="ah-ways">
        {(all ? list : list.slice(0, FIRST)).map((n) => (
          <li key={n.key}>
            {/* A booking's own words say what to do ("Book: Return train") */}
            <button type="button" onClick={() => openDoToday(n)} aria-label={n.kind === "book" ? undefined : needLabel(n)}>
              <Icon name={TODO_ICON[n.kind]} className={n.urgent ? "ah-red" : undefined} strokeWidth={1.9} />
              <span>
                <b>{n.title}</b>
                <small>{n.text}</small>
              </span>
              <Icon name="chevronRight" strokeWidth={1.9} />
            </button>
          </li>
        ))}
      </ul>
      {list.length > FIRST && (
        <button type="button" onClick={() => setAll((v) => !v)} className="ah-more">
          {all ? "Show fewer" : `Show ${list.length - FIRST} more`}
        </button>
      )}
    </section>
  );
}

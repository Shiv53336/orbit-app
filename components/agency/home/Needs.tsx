"use client";

import { useEffect, useState } from "react";
import { homeNeeds, type HomeNeed } from "@/lib/clientTrip";
import { useCollection } from "@/lib/hooks";
import type { DoToday } from "@/lib/people";
import { navigate } from "@/lib/router";
import type { Booking, Trip } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { PaperHead } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";

export const TODO_ICON: Record<DoToday["kind"], IconName> = { roll: "flag", pay: "wallet", ids: "idCard", join: "users" };

/** Opens the right tool on the trip a "Do today" line is about (the phone's list and the desk's both use it) */
export function openDoToday(d: Pick<DoToday, "trip" | "kind">) {
  patchTripUI(d.trip.id, { manageOpen: d.kind === "roll" ? "roll" : d.kind === "pay" ? "pay" : d.kind === "ids" ? "ids" : "people" });
  navigate({ name: "trip", tripId: d.trip.id, tab: "manage" });
}

function openNeed(n: HomeNeed) {
  if (n.kind === "book") navigate({ name: "trip", tripId: n.trip.id, tab: "todo" });
  else openDoToday({ trip: n.trip, kind: n.kind });
}

/** Watches one trip's bookings for the list below. Renders nothing. */
function TripBookings({ tripId, onItems }: { tripId: string; onItems: (tripId: string, items: Booking[]) => void }) {
  const items = useCollection(tripId, "bookings");
  useEffect(() => onItems(tripId, items), [tripId, items, onItems]);
  return null;
}

/** The bookings of these trips, by trip, and what has to be on the page to follow them. */
export function useBookings(trips: Trip[]) {
  const [byTrip, setByTrip] = useState<Record<string, Booking[]>>({});
  const [report] = useState(() => (tripId: string, items: Booking[]) => setByTrip((m) => (m[tripId] === items ? m : { ...m, [tripId]: items })));
  const watch = trips.map((t) => <TripBookings key={t.id} tripId={t.id} onItems={report} />);
  return { byTrip, watch };
}

const FIRST = 4;

/** What needs the agency today, across every trip. Each line opens the right tool on its trip. */
export function Needs({ todo, trips, now }: { todo: DoToday[]; /** The trips whose urgent bookings count (lib/clientTrip.ts bookingTrips) */ trips: Trip[]; now: Date }) {
  const [all, setAll] = useState(false);
  const { byTrip, watch } = useBookings(trips);
  const list = homeNeeds(todo, trips, byTrip, now);
  if (!list.length)
    return (
      <>
        {watch}
        <p className="ah-calm">
          <Icon name="check" className="w-5 h-5 shrink-0" strokeWidth={2.8} />
          Nothing needs you right now
        </p>
      </>
    );
  return (
    <section aria-labelledby="ah-needs" className="pp-blk">
      {watch}
      <PaperHead id="ah-needs" title="Needs you today" side={`${list.length} thing${list.length === 1 ? "" : "s"}`} />
      <ul className="ah-ways">
        {(all ? list : list.slice(0, FIRST)).map((n) => (
          <li key={n.key}>
            <button type="button" onClick={() => openNeed(n)} aria-label={`${n.action}: ${n.title}, ${n.text}`}>
              <Icon name={n.kind === "book" ? "ticket" : TODO_ICON[n.kind]} className={n.urgent ? "ah-red" : undefined} strokeWidth={1.9} />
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

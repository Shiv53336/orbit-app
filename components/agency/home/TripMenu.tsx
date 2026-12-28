"use client";

import type { Trip } from "@/lib/types";
import { fmtTripRange } from "@/lib/dates";
import { navigate } from "@/lib/router";
import { copyInvite, inviteLabel, shareInvite } from "../../trip/actions";
import { InviteRow, MenuCard, MenuRow } from "../../ui/MenuRow";
import { Sheet } from "../../ui/Sheet";

/** The three dots on the picture: the quick things to do with a trip without opening it first. */
export function TripMenu({ trip, onCopy, onClose }: { trip: Trip; onCopy: () => void; onClose: () => void }) {
  const planned = trip.days.filter((d) => d.stops.length).length;
  const go = (tab: "manage" | "itinerary") => {
    onClose();
    navigate({ name: "trip", tripId: trip.id, tab });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <>
          <span className="block truncate">{trip.name}</span>
          <span className="block t-label font-semibold text-muted mt-0.5">{fmtTripRange(trip)}</span>
        </>
      }
    >
      <div className="pb-1">
        <MenuCard>
          <MenuRow icon="users" label="Manage the trip" sub="Travellers, payments, rooms and tickets" onClick={() => go("manage")} />
          <MenuRow icon="calendar" label="Open the plan" sub={`${planned} of ${trip.days.length} day${trip.days.length === 1 ? "" : "s"} planned`} onClick={() => go("itinerary")} />
          <MenuRow
            icon="copy"
            label="Copy as a new trip"
            sub="Same plan, new dates and travellers"
            onClick={() => {
              onClose();
              onCopy();
            }}
          />
          <InviteRow
            code={trip.code}
            onShare={() => {
              onClose();
              void shareInvite(trip);
            }}
            onCopy={() => void copyInvite(trip)}
            shareLabel={inviteLabel()}
          />
        </MenuCard>
      </div>
    </Sheet>
  );
}

"use client";

import { fmtTripRange } from "@/lib/dates";
import { PrepView } from "./PrepView";
import { TabBody, TripHeader } from "./parts";
import { useTripData } from "./TripContext";

/** Bookings to make and lists to tick, shared with the whole group. Was "Prep" inside the itinerary. */
export function TodoTab() {
  const { trip } = useTripData();
  return (
    <>
      <TripHeader title="To-do" meta={fmtTripRange(trip)} />
      <TabBody>
        <div className="p-3.5 space-y-3.5">
          <PrepView />
        </div>
      </TabBody>
    </>
  );
}

"use client";

import { PrepView } from "./PrepView";
import { TabBody, TripHeader } from "./parts";

/** Bookings to make and lists to tick, shared with the whole group. Was "Prep" inside the itinerary. */
export function TodoTab() {
  return (
    <>
      <TripHeader title="To-do" />
      <TabBody>
        <div className="p-3.5 space-y-3.5">
          <PrepView />
        </div>
      </TabBody>
    </>
  );
}

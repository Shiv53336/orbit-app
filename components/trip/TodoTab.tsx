"use client";

import { useState } from "react";
import { PrepView } from "./PrepView";
import { AddButton, TabBody, TripHeader } from "./parts";

/** Bookings to make and lists to tick, shared with the whole group. Was "Prep" inside the itinerary. */
export function TodoTab() {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <TripHeader title="To-do" action={<AddButton onClick={() => setAdding(true)} label="Add a booking" />} />
      <TabBody>
        <div className="p-3.5 space-y-3.5">
          <PrepView addOpen={adding} onAddClose={() => setAdding(false)} />
        </div>
      </TabBody>
    </>
  );
}

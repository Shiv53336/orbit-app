"use client";

import { useState } from "react";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { PrepView } from "./PrepView";
import { AddButton, TabBody, TripHeader } from "./parts";
import { useTripData } from "./TripContext";

/** Bookings to make and lists to tick, shared with the whole group. Was "Prep" inside the itinerary. */
export function TodoTab() {
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newList, setNewList] = useState(0);
  // An agency's clients add checklists only: bookings are the agency's
  const { canEdit } = useTripData();
  return (
    <>
      <TabBody>
        <TripHeader title="To-do" action={<AddButton onClick={() => (canEdit ? setMenu(true) : setNewList((n) => n + 1))} label={canEdit ? "Add a booking or a checklist" : "Add a checklist"} />} />
        <div className="p-3.5 space-y-3.5">
          <PrepView addOpen={adding} onAddClose={() => setAdding(false)} newListAsk={newList} />
        </div>
      </TabBody>
      {menu && (
        <Sheet open onClose={() => setMenu(false)} title="Add to To-do">
          <MenuCard>
            <MenuRow
              icon="ticket"
              label="Booking"
              sub="A stay, ticket or ride to book"
              onClick={() => {
                setMenu(false);
                setAdding(true);
              }}
            />
            <MenuRow
              icon="check"
              label="Checklist"
              sub="A list to tick off, like packing or documents"
              onClick={() => {
                setMenu(false);
                setNewList((n) => n + 1);
              }}
            />
          </MenuCard>
        </Sheet>
      )}
    </>
  );
}

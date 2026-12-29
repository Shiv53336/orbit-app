"use client";

import type { CSSProperties } from "react";
import { guests, travellers } from "@/lib/agency";
import { tripSpan } from "@/lib/dates";
import { softBreaks } from "@/lib/planText";
import type { Trip } from "@/lib/types";
import { TripThumb } from "../../paper";

/** How many are going, in the same words in every menu: on an agency trip its clients, without the leaders. */
export function whoGoes(trip: Trip): string {
  const n = (trip.agency ? guests(trip) : travellers(trip)).length;
  return trip.agency ? `${n} ${n === 1 ? "traveller" : "travellers"}` : `${n} ${n === 1 ? "person" : "people"}`;
}

/** Which trip a menu is for: its picture, its name and its dates. One long word makes the name smaller; when that is not enough it breaks at a syllable. */
export function MenuHead({ trip }: { trip: Trip }) {
  const longest = Math.max(...trip.name.split(/\s+/).map((w) => w.length));
  return (
    <span className="in-menu-t">
      <TripThumb trip={trip} className="in-menu-pic" />
      <span>
        <b dir="auto" style={{ "--w": longest, textAlign: "start" } as CSSProperties}>
          {softBreaks(trip.name)}
        </b>
        <small>
          {tripSpan(trip)}, {whoGoes(trip)}
        </small>
      </span>
    </span>
  );
}

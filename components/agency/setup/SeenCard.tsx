"use client";

import type { LogoPick } from "@/lib/agencySetup";
import { addDays, fmtSpan, toISODate, tripSpan } from "@/lib/dates";
import type { Trip } from "@/lib/types";
import { Img, useTripPicture } from "../../paper";
import { exampleHere } from "./fields";
import { LogoTile } from "./Logo";

function Card({ sources, trip, when, name, pick }: { sources: string[]; trip: string; when: string; name: string; pick: LogoPick }) {
  return (
    <div className="su-seen">
      <Img sources={sources} />
      <span className="su-seen-chip">
        <LogoTile pick={pick} name={name} />
        <span>{name.trim() || "Your agency"}</span>
      </span>
      <b>{trip}</b>
      <small>{when}</small>
    </div>
  );
}

function Real({ trip, name, pick }: { trip: Trip; name: string; pick: LogoPick }) {
  const picture = useTripPicture(trip);
  return <Card sources={picture.sources} trip={trip.name} when={tripSpan(trip)} name={name} pick={pick} />;
}

/** How a traveller sees the agency on a trip: one of its own trips, or an example while it has none coming up. */
export function SeenCard({ trip, name, pick }: { trip: Trip | null; name: string; pick: LogoPick }) {
  if (trip) return <Real trip={trip} name={name} pick={pick} />;
  const start = addDays(new Date(), 11);
  const example = exampleHere();
  return <Card sources={[example.art]} trip={example.trip} when={fmtSpan(toISODate(start), toISODate(addDays(start, 5)))} name={name} pick={pick} />;
}

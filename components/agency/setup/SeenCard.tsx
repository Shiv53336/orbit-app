"use client";

import { useState } from "react";
import type { LogoPick } from "@/lib/agencySetup";
import { addDays, fmtSpan, toISODate, tripEndISO } from "@/lib/dates";
import type { Trip } from "@/lib/types";
import { Img, useTripPicture } from "../../paper";
import { PhotoCreditsSheet } from "../../trip/PhotoCredits";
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
  const [credits, setCredits] = useState(false);
  return (
    <>
      <Card sources={picture.sources} trip={trip.name} when={fmtSpan(trip.startDate, tripEndISO(trip))} name={name} pick={pick} />
      {picture.credit && (
        <button type="button" className="su-credit" onClick={() => setCredits(true)}>
          Photo credits
        </button>
      )}
      {credits && picture.credit && <PhotoCreditsSheet photos={[picture.credit]} onClose={() => setCredits(false)} />}
    </>
  );
}

/** How a traveller sees the agency on a trip: one of its own trips, or an example while it has none coming up. */
export function SeenCard({ trip, name, pick }: { trip: Trip | null; name: string; pick: LogoPick }) {
  if (trip) return <Real trip={trip} name={name} pick={pick} />;
  const start = addDays(new Date(), 11);
  return <Card sources={["/art/river.jpg"]} trip="Kashi yatra" when={fmtSpan(toISODate(start), toISODate(addDays(start, 5)))} name={name} pick={pick} />;
}

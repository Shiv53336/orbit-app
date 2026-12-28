"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { tripPhase } from "@/lib/dates";
import { spanOf } from "@/lib/homeTrip";
import type { AppUser, Trip } from "@/lib/types";
import { Img, PaperHead, PaperRow, useTripPicture } from "../../paper";
import { cn } from "../../ui/cn";
import { creditFor, useReportCredit, type OnCredit } from "./Credits";
import { openTrip } from "./open";

/** A trip that is coming up: a small ticket lying on its side. All of it opens the trip; the organiser can tap the dates to change them. */
function MiniTicket({ trip, now, user, onDates, onCredit }: { trip: Trip; now: Date; user: AppUser; onDates: (t: Trip) => void; onCredit?: OnCredit }) {
  const picture = useTripPicture(trip);
  useReportCredit(`mini-${trip.id}`, creditFor(trip, picture), onCredit);
  const phase = tripPhase(trip, now);
  const span = spanOf(trip, now);
  const owner = trip.ownerId === user.id;
  return (
    <li>
      <div className="pp-mini hm-mini">
        <button type="button" onClick={() => openTrip(trip)} aria-label={`Open ${trip.name}`} className="hm-mini-open" />
        <span className="pp-mini-pic" data-trip-photo={trip.id} aria-hidden>
          <Img sources={picture.credit ? picture.sources.slice(1) : picture.sources} />
        </span>
        <span className="pp-mini-text">
          <b>{trip.name}</b>
          <small>
            {owner ? (
              <button type="button" className="hm-mini-dates" onClick={() => onDates(trip)} aria-label={`${span}. Change dates of ${trip.name}`}>
                {span}
              </button>
            ) : (
              span
            )}
          </small>
          {phase.phase === "upcoming" && <em>{phase.inDays === 1 ? "Tomorrow" : `In ${phase.inDays} days`}</em>}
        </span>
      </div>
    </li>
  );
}

export function ComingUp({ title, trips, ...rest }: { title: string; trips: Trip[]; now: Date; user: AppUser; onDates: (t: Trip) => void; onCredit?: OnCredit }) {
  if (!trips.length) return null;
  return (
    <section className="pp-blk hm-near" aria-labelledby="hm-coming">
      <PaperHead id="hm-coming" title={title} side={trips.length > 1 ? `${trips.length} trips` : undefined} />
      <ul>
        {trips.map((t) => (
          <MiniTicket key={t.id} trip={t} {...rest} />
        ))}
      </ul>
    </section>
  );
}

/** A finished trip: its picture with the name on it */
function Memory({ trip, now, onCredit }: { trip: Trip; now: Date; onCredit?: OnCredit }) {
  const picture = useTripPicture(trip);
  useReportCredit(`mem-${trip.id}`, creditFor(trip, picture), onCredit);
  return (
    <li>
      <button type="button" onClick={() => openTrip(trip)} className={cn("pp-mem hm-mem", trip.name.length > 28 && "hm-mem-long")} data-trip-photo={trip.id}>
        <Img sources={picture.sources} />
        <span>
          <b>{trip.name}</b>
          {spanOf(trip, now)}
        </span>
      </button>
    </li>
  );
}

/** The pictures are large: the last few, and the rest one tap away */
const RECENT = 3;
/** Opened once, the list stays open while the app is: somebody back from an old trip wants to go on where they were */
let allOpen = false;

export function Memories({ trips, ...rest }: { trips: Trip[]; now: Date; onCredit?: OnCredit }) {
  const [all, setAll] = useState(allOpen);
  const list = useRef<HTMLUListElement>(null);
  function showAll() {
    allOpen = true;
    flushSync(() => setAll(true));
    // The button is gone: the keyboard goes on with the first trip it brought
    list.current?.querySelectorAll<HTMLElement>("button")[RECENT]?.focus();
  }
  if (!trips.length) return null;
  // One more would only be swapped for the button
  const shown = all || trips.length <= RECENT + 1 ? trips : trips.slice(0, RECENT);
  return (
    <section className="pp-blk" aria-labelledby="hm-memories">
      <PaperHead id="hm-memories" title="Memories" side={trips.length > 1 ? `${trips.length} trips` : undefined} />
      <ul ref={list}>
        {shown.map((t) => (
          <Memory key={t.id} trip={t} {...rest} />
        ))}
      </ul>
      {shown.length < trips.length && <PaperRow className="mt-1" onClick={showAll}>{`Show all ${trips.length} trips`}</PaperRow>}
    </section>
  );
}

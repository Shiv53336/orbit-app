"use client";

import { useMemo, useState } from "react";
import { copyCards } from "@/lib/clientTrip";
import { departureRows, filterRows } from "@/lib/desk";
import { LONG_LIST } from "@/lib/people";
import type { Trip } from "@/lib/types";
import { Img, useTripPicture } from "../../paper";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { ReadingRow, type Reading } from "./ReadingRow";

/** Earlier trips shown before "Show all" */
const FIRST = 6;

function Earlier({ trip, card, on, onPick }: { trip: Trip; card?: { when: string; what: string }; on: boolean; onPick: () => void }) {
  const picture = useTripPicture(trip);
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className="ah-pick">
      <Img sources={picture.sources} />
      <span>
        <b>
          <em className="line-clamp-4">{trip.name}</em>
        </b>
        <small>{card?.when}</small>
        <small>{card?.what}</small>
      </span>
      <i aria-hidden>
        <Icon name="check" strokeWidth={3.2} />
      </i>
    </button>
  );
}

/** What was read, for the row: its name and what was found in it */
export interface Read {
  label: string;
  /** "4 days and 12 stops found", or that it waits for the trip */
  found: string;
}

/** Question 1: from an itinerary, from an earlier trip, or from nothing. */
export function PlanStep({
  trips,
  read,
  reading,
  problem,
  copy,
  blank,
  now,
  note,
  onImport,
  onCancel,
  onLater,
  onText,
  onCheck,
  onCopy,
  onBlank,
  onStartOver,
}: {
  trips: Trip[];
  read: Read | null;
  reading: Reading | null;
  problem: string;
  copy: string | null;
  blank: boolean;
  now: Date;
  /** What happens to an itinerary that waits for the trip, or "" */
  note: string;
  onImport: () => void;
  onCancel: () => void;
  /** Keep the file and read it once the trip exists (the AI had no room for it now); null when that can't help */
  onLater: (() => void) | null;
  /** Back to the pasted text that could not be read; null when it was a file */
  onText: (() => void) | null;
  /** Look at the stops that were found; null when there are none yet */
  onCheck: { label: string; run: () => void } | null;
  onCopy: (t: Trip) => void;
  onBlank: () => void;
  /** Empties the page; null while there is nothing to empty */
  onStartOver: (() => void) | null;
}) {
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const long = trips.length > LONG_LIST;
  const cards = useMemo(() => copyCards(trips, now), [trips, now]);
  const rows = useMemo(() => (long ? departureRows(trips, new Date()) : null), [long, trips]);
  const found = useMemo(() => {
    if (!rows || !query.trim()) return trips;
    const ids = new Set(filterRows(rows, query).map((r) => r.id));
    return trips.filter((t) => ids.has(t.id));
  }, [rows, query, trips]);
  // A trip picked further down (or on another screen) is always among the ones shown
  const picked = trips.find((t) => t.id === copy);
  const few = found.slice(0, FIRST);
  const shown = all || query ? found : picked && !few.includes(picked) ? [picked, ...few.slice(0, FIRST - 1)] : few;
  return (
    <>
      {reading ? (
        <ReadingRow reading={reading} onCancel={onCancel} />
      ) : (
        <button type="button" onClick={onImport} className={cn("ah-imq", read && "ah-on")}>
          <Icon name={read ? "check" : "file"} strokeWidth={read ? 2.6 : 1.9} />
          <span>
            <b>{read ? read.label : "Import my itinerary"}</b>
            <small>{read ? read.found : "PDF, photo or WhatsApp"}</small>
          </span>
          {read ? <em>Change</em> : <Icon name="chevronRight" strokeWidth={1.9} />}
        </button>
      )}
      {problem && (
        <div role="alert" className="ah-problem">
          <p>{problem}</p>
          {onText && (
            <button type="button" onClick={onText} className="ah-link">
              Change the text
            </button>
          )}
          {onLater && (
            <button type="button" onClick={onLater} className="ah-link">
              Read it after the trip is made
            </button>
          )}
        </div>
      )}
      {note && (
        <p role="status" className="ah-hint">
          {note}
        </p>
      )}
      {onCheck && (
        <button type="button" onClick={onCheck.run} className="pp-row mt-1 px-1">
          <span>{onCheck.label}</span>
          <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        </button>
      )}

      {!problem && !reading && onLater && (
        <button type="button" onClick={onLater} className="ah-link px-1">
          Let Orbit AI read it when the trip is made
        </button>
      )}

      {trips.length > 0 && (
        <>
          <h2 id="ah-earlier">Or copy an earlier trip</h2>
          {long && (
            <label className="ah-find mb-3">
              <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={2} />
              <span className="sr-only">Search your trips</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="A trip, a place or a traveller" enterKeyHint="search" />
            </label>
          )}
          <div className="ah-grid" role="group" aria-labelledby="ah-earlier">
            {shown.map((t) => (
              <Earlier key={t.id} trip={t} card={cards.get(t.id)} on={t.id === copy} onPick={() => onCopy(t)} />
            ))}
          </div>
          {query && !found.length && (
            <p role="status" className="ah-hint">
              No trip or traveller matches.
            </p>
          )}
          {!query && trips.length > FIRST && (
            <button type="button" onClick={() => setAll((v) => !v)} className="ah-more">
              {all ? "Show fewer" : `Show all ${trips.length} trips`}
            </button>
          )}
          {copy && <p className="ah-hint">The plan, the bookings to make, the checklists, the price, contacts and hotels come along. Travellers, tickets and photos start empty.</p>}
        </>
      )}

      <button type="button" aria-pressed={blank} onClick={onBlank} className={cn("ah-blank", blank && "ah-on")}>
        <Icon name={blank ? "check" : "pencil"} strokeWidth={blank ? 2.6 : 1.9} />
        <span>
          <b>Start from blank</b>
          <small>Name the trip and build the days yourself</small>
        </span>
        {!blank && <Icon name="chevronRight" strokeWidth={1.9} />}
      </button>
      {onStartOver && (
        <button type="button" onClick={onStartOver} className="ah-more">
          Start over
        </button>
      )}
    </>
  );
}

"use client";

import { useMemo, useState } from "react";
import { sortStops } from "@/lib/dates";
import { stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { Icon } from "../../ui/Icon";
import { PhotoCreditsSheet } from "../PhotoCredits";
import { StopPickerSheet } from "../StopPicker";
import { useTripData } from "../TripContext";
import type { Stop } from "@/lib/types";
import type { PlacePhoto } from "@/lib/placePhoto";
import type { PlanActs } from "./acts";
import { ownPhotos, StopPic, useStopPhotos } from "./StopPic";

/** The Plan's Notes: every stop's note on a card of its own, day by day. A tap opens the stop. */
export function NotesPanel({ acts, onAdd }: { acts: PlanActs; onAdd: (stop: Stop, day: number) => void }) {
  const { trip, photos, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [picking, setPicking] = useState(false);
  const [credits, setCredits] = useState(false);
  const notes = useMemo(
    () =>
      trip.days.flatMap((d, i) =>
        sortStops(d.stops)
          .filter((s) => s.note?.trim())
          .map((s) => ({ s, day: i + 1 })),
      ),
    [trip.days],
  );
  const photoOf = useStopPhotos(useMemo(() => notes.map((n) => n.s), [notes]));
  const own = useMemo(() => ownPhotos(photos), [photos]);
  const shown = [...new Map(notes.map((n) => photoOf(n.s)).filter((p): p is PlacePhoto => !!p).map((p) => [p.source, p])).values()];
  const hasStops = trip.days.some((d) => d.stops.length > 0);
  return (
    <>
      <div className="pl-sec">
        <h2>Trip notes</h2>
        {canEdit && hasStops && (
          <button type="button" className="pp-quiet" onClick={() => setPicking(true)}>
            <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={1.9} />
            Add a note
          </button>
        )}
      </div>
      {notes.map(({ s, day }) => (
        <button key={s.id} type="button" data-note={s.id} className="pl-nt" onClick={() => acts.openStop(s, day)}>
          <StopPic stop={s} photo={photoOf(s)} own={own.get(s.id)} className="pl-pic-tile" />
          <span>
            <b>{stopNote(s, en)}</b>
            <small>
              {stopPlace(s, en).split(/\s[—–-]\s|,|\(/)[0].trim()}, day {day}
            </small>
          </span>
          <Icon name="chevronRight" strokeWidth={1.9} />
        </button>
      ))}
      {!notes.length && (
        <div className="pp-card mt-2.5 p-5">
          <p className="t-title text-ink">No notes yet</p>
          <p className="pl-p mt-1">Notes you add to a stop, like what to carry or a dress code, show up here.</p>
        </div>
      )}
      {shown.length > 0 && (
        <div className="pl-foot">
          <button type="button" className="pl-link" onClick={() => setCredits(true)}>
            Photo credits
          </button>
        </div>
      )}
      {credits && <PhotoCreditsSheet photos={shown} onClose={() => setCredits(false)} />}
      {picking && (
        <StopPickerSheet
          trip={trip}
          value=""
          noGeneral
          title="Which stop is the note for?"
          onPick={(id) => {
            const day = trip.days.findIndex((d) => d.stops.some((s) => s.id === id)) + 1;
            const stop = trip.days[day - 1]?.stops.find((s) => s.id === id);
            // After the picker has gone, so the page that opens is on top of nothing
            if (stop) setTimeout(() => onAdd(stop, day), 0);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

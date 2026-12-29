"use client";

import { useMemo, useState } from "react";
import { sortStops } from "@/lib/dates";
import { stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { stopName, tellsSomething } from "@/lib/stopNotes";
import { Icon } from "../../ui/Icon";
import { StopPickerSheet } from "../StopPicker";
import { useTripData } from "../TripContext";
import type { Stop } from "@/lib/types";
import type { PlanActs } from "./acts";
import { StopPic } from "./StopPic";

/** The Plan's Notes: every stop's note on a card of its own, day by day. A tap opens the stop. */
export function NotesPanel({ acts, onAdd }: { acts: PlanActs; onAdd: (stop: Stop, day: number) => void }) {
  const { trip, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [picking, setPicking] = useState(false);
  const notes = useMemo(
    () =>
      trip.days.flatMap((d, i) =>
        sortStops(d.stops)
          .filter((s) => tellsSomething(s.note))
          .map((s) => ({ s, day: i + 1 })),
      ),
    [trip.days],
  );
  const ofDays = trip.days.flatMap((d, i) => (d.notes?.length || d.late || d.stayNote ? [{ d, day: i + 1 }] : []));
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
      {ofDays.map(({ d, day }) => (
        <button key={`day-${day}`} type="button" className="pl-nt" onClick={() => acts.dayNotes(day)}>
          <span className="pl-pic pl-pic-tile pl-nd" aria-hidden>
            {day}
          </span>
          <span>
            <b className="line-clamp-4">{d.notes?.join("\n") || d.late || d.stayNote}</b>
            <small>Day{"\u00a0"}{day}, the whole day</small>
          </span>
          <Icon name="chevronRight" strokeWidth={1.9} />
        </button>
      ))}
      {notes.map(({ s, day }) => (
        <button key={s.id} type="button" data-note={s.id} className="pl-nt" onClick={() => acts.openStop(s, day)}>
          <StopPic stop={s} className="pl-pic-tile" />
          <span>
            <b>{stopNote(s, en)}</b>
            <small>
              {stopName(stopPlace(s, en))}, day{"\u00a0"}{day}
            </small>
          </span>
          <Icon name="chevronRight" strokeWidth={1.9} />
        </button>
      ))}
      {!notes.length && !ofDays.length && (
        <div className="pp-card mt-2.5 p-5">
          <p className="t-title text-ink">No notes yet</p>
          <p className="pl-p mt-1">
            {canEdit ? "Notes you add to a stop, like what to carry or a dress code, show up here." : `What ${trip.agency?.name ?? "the organiser"} writes about a stop, like what to carry or a dress code, shows up here.`}
          </p>
        </div>
      )}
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

"use client";

import type { ReactNode } from "react";
import { spanDays } from "@/lib/dates";
import { toDestinations } from "@/lib/destinations";
import { daysWords } from "@/lib/newTrip";
import type { PlacePhoto } from "@/lib/placePhoto";
import { LengthChips, RangeCalendar, type DayRange } from "../../ui/RangeCalendar";
import type { TripPlace } from "./NewTripFlow";
import { DaysStepper, PlaceThumb } from "./pieces";

/** Step 2: when. A calendar, quick lengths, and the days shared out between the places. */
export function StepWhen({
  range,
  onRange,
  note,
  stays,
  photos,
  arts,
  onDays,
  onCredits,
  more,
}: {
  range: DayRange;
  onRange: (r: DayRange) => void;
  note: string;
  stays: TripPlace[];
  photos: (PlacePhoto | null)[];
  arts: string[];
  onDays: (i: number, by: 1 | -1) => void;
  onCredits: (photos: PlacePhoto[]) => void;
  /** The row that leads to "More options", when this is the last step */
  more?: ReactNode;
}) {
  const days = range.to ? spanDays(range.from, range.to) : 0;
  const credits = photos.filter((p): p is PlacePhoto => !!p);
  return (
    <>
      <div className="mt-5">
        <RangeCalendar from={range.from} to={range.to} onChange={onRange} />
      </div>
      <div className="mt-3">
        <LengthChips from={range.from} to={range.to} onChange={onRange} />
      </div>
      <p className="nt-note" aria-live="polite">
        {note}
      </p>
      {stays.length > 1 && days >= stays.length && (
        <>
          <h3 className="nt-h">Days in each place</h3>
          <ol className="nt-box">
            {toDestinations(stays).map((d, i) => (
              <li key={d.id} className="nt-row">
                <PlaceThumb photo={photos[i]} art={arts[i]} />
                <span className="nt-grow">
                  <b>{d.name}</b>
                  <small>{daysWords(d.fromDay, d.toDay)}</small>
                </span>
                <DaysStepper value={stays[i].days} name={d.name} less={stays[i].days > 1} more={stays.some((s, j) => j !== i && s.days > 1)} onChange={(by) => onDays(i, by)} />
              </li>
            ))}
          </ol>
        </>
      )}
      {credits.length > 0 && (
        <button type="button" className="nt-credits" onClick={() => onCredits(credits)}>
          Photo credits
        </button>
      )}
      {more}
    </>
  );
}

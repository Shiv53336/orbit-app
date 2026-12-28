"use client";

import type { ReactNode } from "react";
import { spanDays } from "@/lib/dates";
import { toDestinations } from "@/lib/destinations";
import { daysWords } from "@/lib/newTrip";
import { LengthChips, RangeCalendar, type DayRange } from "../../ui/RangeCalendar";
import type { TripPlace } from "./NewTripFlow";
import { DaysStepper, PlaceThumb } from "./pieces";

/** Step 2: when. A calendar, quick lengths, and the days shared out between the places. */
export function StepWhen({
  range,
  onRange,
  note,
  stays,
  arts,
  onDays,
  more,
}: {
  range: DayRange;
  onRange: (r: DayRange) => void;
  note: string;
  stays: TripPlace[];
  arts: string[];
  onDays: (i: number, by: 1 | -1) => void;
  /** The row that leads to "More options", when this is the last step */
  more?: ReactNode;
}) {
  const days = range.to ? spanDays(range.from, range.to) : 0;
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
                <PlaceThumb art={arts[i]} />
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
      {more}
    </>
  );
}

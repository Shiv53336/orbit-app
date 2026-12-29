"use client";

import { useEffect, useMemo, useRef } from "react";
import { clashes, lastDay, monthGrid, monthStrip } from "@/lib/clientTrip";
import { firstWeekday, weekdayNames } from "@/lib/week";
import { MAX_TRIP_DAYS, fmtSpan, parseISODate, toISODate, tripEndISO } from "@/lib/dates";
import type { Trip } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { SwitchRow } from "../../ui/Toggle";
import { cn } from "../../ui/cn";

const say = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", o);

/** Fewer or more, one at a time */
export function Stepper({ value, min, max, onChange, less, more }: { value: number; min: number; max: number; onChange: (n: number) => void; less: string; more: string }) {
  return (
    <div className="ah-stepper">
      <button type="button" aria-label={less} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Icon name="minus" strokeWidth={2} />
      </button>
      <b aria-live="polite">{value}</b>
      <button type="button" aria-label={more} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Icon name="plus" strokeWidth={2} />
      </button>
    </div>
  );
}

/** Question 2: tap the first day. The plan says how long the trip is; a blank one asks. */
export function WhenStep({
  now,
  start,
  unsure,
  onUnsure,
  days,
  askDays,
  hint,
  view,
  trips,
  onView,
  onStart,
  onDays,
}: {
  now: Date;
  start: string | null;
  /** "I don't have dates yet": the calendar goes, and only the length is asked */
  unsure: boolean;
  onUnsure: (on: boolean) => void;
  days: number;
  askDays: boolean;
  /** What the itinerary itself says about its dates */
  hint: string;
  /** The month on screen */
  view: { year: number; month: number };
  trips: Trip[];
  onView: (v: { year: number; month: number }) => void;
  onStart: (iso: string) => void;
  onDays: (n: number) => void;
}) {
  const today = toISODate(now);
  // The week starts where this phone's region starts it, as in the traveller's own New trip
  const week = firstWeekday();
  const months = useMemo(() => {
    const list = monthStrip(now);
    // A date outside the strip (an old plan dated far ahead) still has its month there
    return list.some((m) => m.year === view.year && m.month === view.month) ? list : [...list, view].sort((a, b) => a.year - b.year || a.month - b.month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, view.year, view.month]);
  const strip = useRef<HTMLDivElement>(null);
  // The picked month stands at the left edge, as the first one to look at
  useEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - 16;
  }, [view.year, view.month, unsure]);

  const end = start ? lastDay(start, days) : null;
  const clash = useMemo(() => (start && !unsure ? clashes(trips, start, days, now) : []), [trips, start, unsure, days, now]);
  const thisYear = now.getFullYear();
  return (
    <>
      {!unsure && (
        <>
          <div ref={strip} className="ah-months" role="group" aria-label="Month">
            {months.map((m) => {
              const d = new Date(m.year, m.month, 1);
              // Months more than a year away say which year they are in
              const far = m.year > thisYear + 1 || (m.year === thisYear + 1 && m.month >= now.getMonth());
              return (
                <button key={`${m.year}-${m.month}`} type="button" aria-label={say(d, { month: "long", year: "numeric" })} aria-pressed={m.year === view.year && m.month === view.month} onClick={() => onView(m)} className={cn(m.year === thisYear && m.month === now.getMonth() && "ah-this")}>
                  {say(d, { month: "short" })}
                  {far && ` ${m.year}`}
                </button>
              );
            })}
          </div>
          <div className="ah-cal">
            <h3 aria-live="polite">{say(new Date(view.year, view.month, 1), { month: "long", year: "numeric" })}</h3>
            <div className="ah-days">
              {weekdayNames(week).map((d) => (
                <span key={d} aria-hidden>
                  {d}
                </span>
              ))}
              {monthGrid(view.year, view.month, week).map((iso, i) => {
                if (!iso) return <span key={i} aria-hidden />;
                const first = iso === start;
                const last = iso === end;
                const many = !!end && end !== start;
                const d = parseISODate(iso);
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => onStart(iso)}
                    aria-pressed={first}
                    aria-current={iso === today ? "date" : undefined}
                    aria-label={`${say(d, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${first ? ", first day" : ""}${last ? ", last day" : ""}`}
                    className={cn(iso < today && "ah-gone", start && end && iso > start && iso < end && "ah-in", (first || last) && "ah-end-day", first && many && "ah-first", last && many && "ah-last")}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
      {clash.length > 0 ? (
        <div className="ah-clash" role="status">
          <Icon name="calendar" strokeWidth={1.9} />
          <span>
            <b>
              {clash[0].name}
              {clash.length > 1 && ` and ${clash.length - 1} more`} {clash.length > 1 ? "run" : "runs"} then too
            </b>
            <small>{fmtSpan(clash[0].startDate, tripEndISO(clash[0]))}. You may need a second leader.</small>
          </span>
        </div>
      ) : (
        <p className="ah-hint">{[unsure ? "" : hint, unsure ? "You can pick the dates later, on the trip." : !start ? "Tap the first day. Orbit fills in the last one." : start < today ? "This trip starts in the past." : "You can change the dates later."].filter(Boolean).join(" ")}</p>
      )}
      <div className="ah-box ah-apart">
        <div className="ah-switch">
          <SwitchRow id="ah-unsure" title="I don't have dates yet" checked={unsure} onChange={onUnsure} />
        </div>
        {askDays && (
          <div className="ah-line">
            <span>
              <b>How many days?</b>
              <small>You can change this later</small>
            </span>
            <Stepper value={days} min={1} max={MAX_TRIP_DAYS} onChange={onDays} less="One day less" more="One day more" />
          </div>
        )}
      </div>
    </>
  );
}

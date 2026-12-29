"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { fmtTime, sortStops } from "@/lib/dates";
import { lateSoFar } from "@/lib/lateDay";
import { lateWords } from "@/lib/manage";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import type { Stop } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { going } from "@/lib/skipped";

/** "7:30" for "7:30 AM": under a dot there is room for the hour only, and the day reads from left to right */
const short = (t: string) => fmtTime(t).replace(/\s?[AP]M$/, "");

/** The day's stops as a line of dots: ticked off, the next one, still to come. */
export function TodayRoute({ day, next }: { day: number; next: Stop | null }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const stops = useMemo(() => sortStops(going(trip.days[day - 1]?.stops ?? [])), [trip.days, day]);
  // On a busy day the line opens at the stop the group is at, with the one before it still in view
  const row = useRef<HTMLOListElement>(null);
  const at = next?.id;
  useLayoutEffect(() => {
    const el = row.current;
    const li = el?.querySelector<HTMLElement>(".mg-n") ?? (el?.querySelector(".mg-d") && el.querySelector<HTMLElement>("li:not(.mg-d)")) ?? null;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (li) el.scrollLeft += li.getBoundingClientRect().left - el.getBoundingClientRect().left - li.offsetWidth * 1.5;
    else if (stops.every((s) => s.done)) el.scrollLeft = el.scrollWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, day, stops.length]);
  if (!stops.length) return null;
  const done = stops.filter((s) => s.done).length;
  const late = lateSoFar(trip, day);
  return (
    <section aria-label="Today" className="pp-blk" style={{ paddingTop: 22 }}>
      <div className="pp-hd">
        <h2>Today</h2>
        <span>
          {done} of {stops.length} done{late > 0 ? `, ${lateWords(late)} late` : ""}
        </span>
      </div>
      <ol ref={row} className="mg-route" tabIndex={stops.length > 6 ? 0 : undefined} aria-label="Today's stops">
        {stops.map((s) => (
          <li key={s.id} className={cn(s.done ? "mg-d" : s.id === next?.id && "mg-n")} aria-current={s.id === next?.id ? "step" : undefined}>
            <i aria-hidden>{s.done && <Icon name="check" className="w-[13px] h-[13px]" strokeWidth={3} />}</i>
            {s.time ? short(s.time) : "Any"}
            <span className="sr-only">
              , {stopPlace(s, en)}
              {s.done ? ", done" : ""}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

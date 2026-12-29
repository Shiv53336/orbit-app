"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { dayDate, fmtTime, hasDates, sortStops } from "@/lib/dates";
import { dayTitle, stopPlace, usePlanEnglish } from "@/lib/planText";
import { sayDay, saysDay } from "@/lib/planWords";
import { knownTime } from "@/lib/soon";
import type { Trip } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { useTripData } from "./TripContext";
import "./plan.css";

/**
 * Value of a stop pick: "" = the general option, a stop id, or "d:<n>" for a
 * whole day (only when `allowDays` is on — e.g. an expense for Day 2 at no stop).
 */
export type StopPick = string;

export function dayPick(day: number): StopPick {
  return `d:${day}`;
}

/** Reads a pick back: which stop and/or which day it points at. */
export function parsePick(trip: Trip, pick: StopPick): { stopId: string | null; day: number | null } {
  if (!pick) return { stopId: null, day: null };
  if (pick.startsWith("d:")) {
    const day = Number(pick.slice(2));
    return { stopId: null, day: day >= 1 && day <= trip.days.length ? day : null };
  }
  const i = trip.days.findIndex((d) => d.stops.some((s) => s.id === pick));
  return i < 0 ? { stopId: null, day: null } : { stopId: pick, day: i + 1 };
}

/** A pick in words: the stop's name, and its day and time to go under it. */
export function pickWords(trip: Trip, pick: StopPick, generalLabel: string, en = false): { name: string; when: string } {
  const { stopId, day } = parsePick(trip, pick);
  if (!day) return { name: generalLabel, when: "" };
  if (!stopId) return { name: `Day ${day}, whole day`, when: "" };
  const stop = trip.days[day - 1].stops.find((s) => s.id === stopId)!;
  const time = knownTime(stop);
  return { name: stopPlace(stop, en), when: [`Day ${day}`, time && fmtTime(time)].filter(Boolean).join(", ") };
}

/** Small letters without accents, so "sao" finds "São". Other scripts keep their marks: in Hindi they are vowels. */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

interface PickerOptions {
  generalLabel?: string;
  allowDays?: boolean;
  title?: string;
  /** Only a stop will do: leave the general option out */
  noGeneral?: boolean;
}

/** The form row: shows the current pick, opens the picker sheet. */
export function StopPickerField({ id, value, onChange, generalLabel = "Whole trip", allowDays, title }: PickerOptions & { id?: string; value: StopPick; onChange: (v: StopPick) => void }) {
  const { trip } = useTripData();
  const [open, setOpen] = useState(false);
  const [en] = usePlanEnglish(trip);
  const linked = !!parsePick(trip, value).day;
  const { name, when } = pickWords(trip, value, generalLabel, en);
  // The label beside it is its name to a screen reader, so what is chosen has to be said as well
  const says = useId();
  return (
    <>
      <button
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        aria-describedby={says}
        aria-haspopup="dialog"
        className="pl-wf flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon name="link" className={cn("w-5 h-5 shrink-0", linked ? "text-orbit-600" : "text-muted")} strokeWidth={1.9} />
          <span id={says} className="min-w-0">
            <span className="line-clamp-2 break-words">{name}</span>
            {when && <small className="block t-label text-muted font-medium tabular-nums">{when}</small>}
          </span>
        </span>
        <Icon name="chevronRight" className="w-5 h-5 text-muted shrink-0" strokeWidth={1.9} />
      </button>
      {open && <StopPickerSheet trip={trip} value={value} onPick={onChange} onClose={() => setOpen(false)} generalLabel={generalLabel} allowDays={allowDays} title={title} />}
    </>
  );
}

function Check() {
  return (
    <span className="pl-tick pl-tick-on" aria-hidden>
      <Icon name="check" strokeWidth={3} />
    </span>
  );
}

/** Screen 6 mock "Link to a Plan stop": search, sticky day headers, one clean row per stop. */
export function StopPickerSheet({
  trip,
  value,
  onPick,
  onClose,
  generalLabel = "Whole trip",
  allowDays = false,
  title = "Link to a Plan stop",
  noGeneral = false,
}: PickerOptions & { trip: Trip; value: StopPick; onPick: (v: StopPick) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const query = plain(q.trim());
  const [en] = usePlanEnglish(trip);
  // A long trip opens at the stop that is chosen, not at day 1
  const list = useRef<HTMLDivElement>(null);
  // In braces: newer browsers give a promise back from it, which React would take for a clean-up
  useEffect(() => {
    list.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "center" });
  }, []);

  const groups = useMemo(
    () =>
      trip.days.map((d, i) => {
        const n = i + 1;
        const header = hasDates(trip) ? `Day ${n}, ${sayDay(dayDate(trip, n))}` : `Day ${n}`;
        // "day 2", "nov 29" or "29 november" finds the whole day; anything else matches stop names.
        const dayHit = !query || plain(header).includes(query) || saysDay(query, n, hasDates(trip) ? dayDate(trip, n) : null);
        // Both names of a translated stop are looked through: people know a place by either
        const stops = sortStops(d.stops).filter((s) => dayHit || plain(`${s.place} ${s.placeEn ?? ""}`).includes(query));
        return { n, header, title: dayTitle(d, en), stops, showDay: allowDays && (dayHit || plain(`${d.title} ${d.titleEn ?? ""}`).includes(query)) };
      }),
    [trip, query, allowDays, en],
  );
  const visible = groups.filter((g) => g.stops.length || g.showDay);
  const showGeneral = !noGeneral && (!query || plain(generalLabel).includes(query));

  function pick(v: StopPick) {
    onPick(v);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="pl-sht">
          {title}
          <small>
            {trip.name}, {trip.days.length} {trip.days.length === 1 ? "day" : "days"}
          </small>
        </span>
      }
      headerExtra={
        <label className="pl-srch !mt-0">
          <span className="sr-only">Search stop or day</span>
          <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Stop or day" autoComplete="off" />
        </label>
      }
    >
      <div ref={list} className="pb-2">
        {showGeneral && (
          <button type="button" onClick={() => pick("")} aria-pressed={value === ""} className="pl-o !border-b-0">
            <span>{generalLabel}</span>
            {value === "" ? <Check /> : <span className="pl-tick" aria-hidden />}
          </button>
        )}

        {visible.map((g) => (
          <div key={g.n}>
            <h3 className="pl-lab sticky -top-2 z-10 pt-3 pb-1.5 !mx-0 !mb-0" style={{ background: "var(--color-warmbg)" }}>
              {g.header}
            </h3>
            <div className="pp-card overflow-hidden px-4">
              {g.showDay && (
                <button type="button" onClick={() => pick(dayPick(g.n))} aria-pressed={value === dayPick(g.n)} className="pl-o">
                  <span>
                    Whole day
                    {g.title ? <small>{g.title}</small> : null}
                  </span>
                  {value === dayPick(g.n) && <Check />}
                </button>
              )}
              {g.stops.map((s) => {
                const sel = value === s.id;
                return (
                  <button key={s.id} type="button" onClick={() => pick(s.id)} aria-pressed={sel} className="pl-o">
                    <span>
                      {stopPlace(s, en)}
                      <small className="tabular-nums">{knownTime(s) ? fmtTime(s.time) : "No time in the plan"}</small>
                    </span>
                    {sel && <Check />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {!showGeneral && visible.length === 0 && <p className="pl-p text-center py-6">{noGeneral && !query ? "No stops yet." : "No matching stops found."}</p>}
      </div>
    </Sheet>
  );
}

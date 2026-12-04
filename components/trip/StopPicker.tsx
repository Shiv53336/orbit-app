"use client";

import { useMemo, useState } from "react";
import { dayDate, fmtMonthDay, fmtTime, sortStops } from "@/lib/dates";
import type { Trip } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { useTripData } from "./TripContext";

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

export function pickLabel(trip: Trip, pick: StopPick, generalLabel: string): string {
  const { stopId, day } = parsePick(trip, pick);
  if (!day) return generalLabel;
  if (!stopId) return `Day ${day} — whole day`;
  const stop = trip.days[day - 1].stops.find((s) => s.id === stopId)!;
  return `Day ${day} • ${stop.place} (${fmtTime(stop.time)})`;
}

interface PickerOptions {
  generalLabel?: string;
  allowDays?: boolean;
  title?: string;
}

/** The form row: shows the current pick, opens the picker sheet. */
export function StopPickerField({ id, value, onChange, generalLabel = "General Trip / Unlinked", allowDays, title }: PickerOptions & { id?: string; value: StopPick; onChange: (v: StopPick) => void }) {
  const { trip } = useTripData();
  const [open, setOpen] = useState(false);
  const linked = !!parsePick(trip, value).day;
  return (
    <>
      <button
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-indigo-400 text-sm font-semibold text-slate-800 flex items-center justify-between gap-2 transition text-left"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Icon name="link" className={cn("w-4 h-4 shrink-0", linked ? "text-indigo-600" : "text-slate-400")} />
          <span className="truncate">{pickLabel(trip, value, generalLabel)}</span>
        </span>
        <Icon name="chevronRight" className="w-4 h-4 text-slate-400 shrink-0" />
      </button>
      {open && <StopPickerSheet trip={trip} value={value} onPick={onChange} onClose={() => setOpen(false)} generalLabel={generalLabel} allowDays={allowDays} title={title} />}
    </>
  );
}

function Check() {
  return (
    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0" aria-hidden>
      <Icon name="check" className="w-3 h-3" strokeWidth={3} />
    </span>
  );
}

/** Screen 6 mock "Link to Itinerary Stop": search, sticky day headers, one clean row per stop. */
export function StopPickerSheet({
  trip,
  value,
  onPick,
  onClose,
  generalLabel = "General Trip / Unlinked",
  allowDays = false,
  title = "Link to Itinerary Stop",
}: PickerOptions & { trip: Trip; value: StopPick; onPick: (v: StopPick) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const groups = useMemo(
    () =>
      trip.days.map((d, i) => {
        const n = i + 1;
        const header = `Day ${n} • ${fmtMonthDay(dayDate(trip, n))}`;
        // "day 2" / "nov 29" finds the whole day; anything else matches stop names.
        const dayHit = !query || header.toLowerCase().includes(query);
        const stops = sortStops(d.stops).filter((s) => dayHit || s.place.toLowerCase().includes(query));
        return { n, header, title: d.title, stops, showDay: allowDays && (dayHit || d.title.toLowerCase().includes(query)) };
      }),
    [trip, query, allowDays],
  );
  const visible = groups.filter((g) => g.stops.length || g.showDay);
  const showGeneral = !query || generalLabel.toLowerCase().includes(query);

  function pick(v: StopPick) {
    onPick(v);
    onClose();
  }

  const rowCls = (sel: boolean) => cn("w-full px-3.5 py-3 flex items-center justify-between gap-2.5 text-left transition", sel ? "bg-indigo-50/80" : "hover:bg-slate-50");

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">{title}</span>
          <span className="block text-[11px] font-semibold text-slate-400 tracking-normal mt-0.5">
            {trip.name} • {trip.days.length} {trip.days.length === 1 ? "Day" : "Days"}
          </span>
        </span>
      }
      headerExtra={
        <label className="relative block">
          <span className="sr-only">Search stop or day</span>
          <Icon name="search" className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search stop or day..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-slate-100/80 border border-slate-200/80 text-base md:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition"
          />
        </label>
      }
    >
      <div className="space-y-3 -mx-1 pb-2">
        {showGeneral && (
          <button
            type="button"
            onClick={() => pick("")}
            aria-pressed={value === ""}
            className={cn(
              "w-full px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-2 transition",
              value === "" ? "bg-indigo-50/90 border-indigo-500 text-indigo-700" : "bg-slate-50 border-slate-200/80 text-slate-800 hover:border-indigo-300",
            )}
          >
            <span className="text-sm font-bold truncate">{generalLabel}</span>
            {value === "" ? <Check /> : <span className="w-5 h-5 rounded-full border-2 border-slate-300 shrink-0" aria-hidden />}
          </button>
        )}

        {visible.map((g) => (
          <div key={g.n} className="space-y-1.5">
            <div className="sticky -top-2 z-10 py-1 bg-white/95 backdrop-blur-xs">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">{g.header}</span>
            </div>
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden bg-white">
              {g.showDay && (
                <button type="button" onClick={() => pick(dayPick(g.n))} aria-pressed={value === dayPick(g.n)} className={rowCls(value === dayPick(g.n))}>
                  <span className={cn("text-sm truncate flex-1", value === dayPick(g.n) ? "text-indigo-700 font-bold" : "text-slate-800 font-semibold")}>
                    Whole day{g.title ? <span className="text-slate-400 font-medium"> — {g.title}</span> : null}
                  </span>
                  {value === dayPick(g.n) && <Check />}
                </button>
              )}
              {g.stops.map((s) => {
                const sel = value === s.id;
                return (
                  <button key={s.id} type="button" onClick={() => pick(s.id)} aria-pressed={sel} className={rowCls(sel)}>
                    <span className={cn("text-sm truncate flex-1", sel ? "text-indigo-700 font-bold" : "text-slate-800 font-semibold")}>{s.place}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-semibold text-slate-500 tabular-nums">{fmtTime(s.time)}</span>
                      {sel && <Check />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {!showGeneral && visible.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No matching stops found.</p>}
      </div>
    </Sheet>
  );
}

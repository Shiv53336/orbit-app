"use client";

import { useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { dayDate, fmtTime, fmtWeekdayMonthDay, sortStops } from "@/lib/dates";
import { currentTrip, moveStopToDay } from "@/lib/ops";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import { intoSlots, missedCutoffs, moveItem, timeSlots, withTimes } from "@/lib/reorder";
import { distinctSlots } from "@/lib/stopTime";
import type { Stop } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { primaryBtn } from "../ui/form";
import { useTripData } from "./TripContext";

/** Each row is this tall, so a drag can tell which row the finger is over. */
const ROW = 64;

/**
 * Reorder one day: drag a stop by its handle (or use the arrows). The day keeps its times
 * and the stops move between them. Tick stops to move several to another day at once.
 */
export function ReorderSheet({ day, onClose }: { day: number; onClose: () => void }) {
  const { trip, docs } = useTripData();
  const [en] = usePlanEnglish(trip);
  const original = useMemo(() => sortStops(trip.days[day - 1]?.stops ?? []), [trip.days, day]);
  // No two slots the same, or stops that share a time could not change places (lib/stopTime.ts distinctSlots)
  const slots = useMemo(() => distinctSlots(timeSlots(original)), [original]);
  const [order, setOrder] = useState<Stop[]>(original);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const shown = drag ? moveItem(order, drag.from, drag.over) : order;
  const placed = intoSlots(shown, slots);
  const misses = missedCutoffs(placed);
  const changed = order.some((s, i) => s.id !== original[i]?.id);

  function onMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!drag) return;
    const box = e.currentTarget.getBoundingClientRect();
    const over = Math.max(0, Math.min(order.length - 1, Math.floor((e.clientY - box.top) / ROW)));
    if (over !== drag.over) setDrag({ ...drag, over });
  }

  function drop() {
    if (!drag) return;
    setOrder(moveItem(order, drag.from, drag.over));
    setDrag(null);
  }

  /** Saves the new order as new times, onto the trip as it is now; Undo puts the old times back. */
  async function save() {
    if (!changed) return onClose();
    setBusy(true);
    const before = Object.fromEntries(original.map((s) => [s.id, s.time]));
    const after = Object.fromEntries(intoSlots(order, slots).map((s) => [s.id, s.time]));
    try {
      const fresh = await currentTrip(trip.id);
      if (fresh) await repo().updateTrip(trip.id, { days: withTimes(fresh.days, day, after) }, fresh);
      onClose();
      toast(`New order saved for Day ${day}`, {
        label: "Undo",
        run: async () => {
          const now = await currentTrip(trip.id);
          if (now) await repo().updateTrip(trip.id, { days: withTimes(now.days, day, before) }, now);
        },
      });
    } finally {
      setBusy(false);
    }
  }

  /** Moves the ticked stops to another day (same times), after saving any new order here. */
  async function moveSelected(to: number) {
    setBusy(true);
    const ids = selected.slice();
    try {
      if (changed) {
        const fresh = await currentTrip(trip.id);
        if (fresh) await repo().updateTrip(trip.id, { days: withTimes(fresh.days, day, Object.fromEntries(intoSlots(order, slots).map((s) => [s.id, s.time]))) }, fresh);
      }
      for (const id of ids) await moveStopToDay(trip.id, id, to, docs);
      onClose();
      toast(`Moved ${ids.length} ${ids.length === 1 ? "stop" : "stops"} to Day ${to}`, {
        label: "Undo",
        run: async () => {
          for (const id of ids) await moveStopToDay(trip.id, id, day, docs);
        },
      });
    } finally {
      setBusy(false);
    }
  }

  const otherDays = trip.days.map((_, i) => i + 1).filter((n) => n !== day);

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Reorder Day {day}</span>
          <span className="block t-label font-semibold text-muted mt-0.5">{fmtWeekdayMonthDay(dayDate(trip, day))}</span>
        </span>
      }
      footer={
        selected.length > 0 ? (
          <div className="space-y-2">
            <p className="t-label text-ink">
              Move {selected.length} {selected.length === 1 ? "stop" : "stops"} to
            </p>
            <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
              {otherDays.map((n) => (
                <button key={n} type="button" disabled={busy} onClick={() => void moveSelected(n)} className={buttonCls({ variant: "primary", size: "md", className: "shrink-0" })}>
                  Day {n}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => void save()} disabled={busy} className={primaryBtn}>
            {busy ? "Saving…" : changed ? "Save new order" : "Done"}
          </button>
        )
      }
    >
      <p className="t-label text-muted -mt-1">Drag a stop by its handle, or use the arrows. The day keeps its times; the stops move between them.</p>
      <div onPointerMove={onMove} onPointerUp={drop} onPointerCancel={() => setDrag(null)} className={cn("relative", drag && "touch-none select-none")} role="list" aria-label={`Stops on Day ${day}`}>
        {placed.map((s, i) => {
          const isDragged = drag ? shown[i]?.id === order[drag.from]?.id : false;
          const sel = selected.includes(s.id);
          const missed = misses.some((m) => m.id === s.id);
          const name = stopPlace(s, en);
          return (
            <div
              key={s.id}
              role="listitem"
              style={{ height: ROW }}
              className={cn("flex items-center gap-1 rounded-xl px-1 -mx-1 transition-colors", isDragged ? "bg-orbit-50 shadow-lg" : sel ? "bg-gold-50" : "")}
            >
              <button
                type="button"
                onClick={() => setSelected(sel ? selected.filter((x) => x !== s.id) : [...selected, s.id])}
                aria-pressed={sel}
                aria-label={`Select ${name}`}
                className="w-10 h-11 flex items-center justify-center shrink-0"
              >
                <span className={cn("w-6 h-6 rounded-md flex items-center justify-center", sel ? "bg-orbit-600 text-white" : "border-2 border-control bg-card")}>
                  {sel && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} />}
                </span>
              </button>
              <span className="w-[62px] shrink-0 t-label font-semibold text-orbit-600">{fmtTime(s.time)}</span>
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink truncate">{name}</span>
                {s.closesAt && (
                  <span className={cn("block t-label truncate", missed ? "font-semibold text-danger" : "font-medium text-muted")}>
                    Closes {fmtTime(s.closesAt)}
                    {missed ? " · would be missed" : ""}
                  </span>
                )}
              </span>
              <button type="button" disabled={i === 0} onClick={() => setOrder(moveItem(order, i, i - 1))} aria-label={`Move ${name} up`} className="w-9 h-11 flex items-center justify-center text-orbit-700 disabled:opacity-45 shrink-0">
                <Icon name="chevronDown" className="w-[18px] h-[18px] rotate-180" strokeWidth={2.4} />
              </button>
              <button type="button" disabled={i === placed.length - 1} onClick={() => setOrder(moveItem(order, i, i + 1))} aria-label={`Move ${name} down`} className="w-9 h-11 flex items-center justify-center text-orbit-700 disabled:opacity-45 shrink-0">
                <Icon name="chevronDown" className="w-[18px] h-[18px]" strokeWidth={2.4} />
              </button>
              <span
                onPointerDown={(e) => {
                  e.preventDefault();
                  setDrag({ from: i, over: i });
                }}
                aria-hidden
                className="w-10 h-12 flex items-center justify-center text-muted cursor-grab touch-none shrink-0"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <circle cx="9" cy="6" r="1.6" />
                  <circle cx="15" cy="6" r="1.6" />
                  <circle cx="9" cy="12" r="1.6" />
                  <circle cx="15" cy="12" r="1.6" />
                  <circle cx="9" cy="18" r="1.6" />
                  <circle cx="15" cy="18" r="1.6" />
                </svg>
              </span>
            </div>
          );
        })}
      </div>
      {misses.length > 0 && (
        <p role="alert" className="rounded-xl bg-gold-50 border border-gold-200 p-3 t-label font-semibold text-gold-800">
          {misses.map((m) => `${stopPlace(m, en)} would be at ${fmtTime(m.time)}, after it closes at ${fmtTime(m.closesAt!)}.`).join(" ")} Move it earlier, or to another day.
        </p>
      )}
    </Sheet>
  );
}

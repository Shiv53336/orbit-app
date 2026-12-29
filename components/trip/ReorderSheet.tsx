"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { dayDate, fmtTime, sortStops } from "@/lib/dates";
import { dateOf, sayDay, weekdayOf } from "@/lib/planWords";
import { moveStopToDay, setTimes, undoAll } from "@/lib/ops";
import { closingTrouble, fixedStops, movable, movedOrder, newTimes } from "@/lib/planOrder";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { going } from "@/lib/skipped";
import type { Stop } from "@/lib/types";
import { edgeScroll } from "../ui/edgeScroll";
import { Icon } from "../ui/Icon";
import { PaperButton } from "../paper";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { ClosingTrouble, LOCKED_SAYS } from "./plan/DayStops";
import { LineIcon } from "./plan/StopPic";
import { useTripData } from "./TripContext";

/**
 * Reorder one day: drag a stop by its handle (or use the arrows). The day keeps its times
 * and the stops move between them; one with a fixed time keeps its own (lib/planOrder.ts). Tick stops to move
 * several to another day at once.
 */
export function ReorderSheet({ day, onClose }: { day: number; onClose: () => void }) {
  const { trip, docs } = useTripData();
  const [en] = usePlanEnglish(trip);
  const original = useMemo(() => sortStops(going(trip.days[day - 1]?.stops ?? [])), [trip.days, day]);
  // Here a finished stop can still change places, as it always could: only a fixed time stays
  const stays = useMemo(() => fixedStops(original), [original]);
  const [order, setOrder] = useState<Stop[]>(original);
  /** The dragged stop, and the place it is over among the ones that can move */
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const free = movable(order, stays);
  const placed = drag ? movedOrder(order, drag.id, drag.over, stays) : order;
  const trouble = closingTrouble(
    original,
    placed.filter((s) => !s.done),
  );
  const changed = order.some((s, i) => s.id !== original[i]?.id);

  const list = useRef<HTMLDivElement>(null);
  const finger = useRef(0);
  const edge = useRef<ReturnType<typeof edgeScroll> | null>(null);
  useEffect(() => () => edge.current?.stop(), []);
  function start(e: ReactPointerEvent, id: string, over: number) {
    e.preventDefault();
    list.current?.setPointerCapture(e.pointerId);
    const box = list.current?.closest<HTMLElement>(".overflow-y-auto");
    finger.current = e.clientY;
    edge.current = box ? edgeScroll(box, () => latest.current()) : null;
    setDrag({ id, over });
  }
  function onMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!drag) return;
    finger.current = e.clientY;
    edge.current?.drag(e.clientY);
    follow();
  }
  /** Rows are as tall as their words: the dragged one takes the next place once the finger is past the middle of the row there */
  function follow() {
    if (!drag || !list.current) return;
    const open = movable(placed, stays);
    const middle = (k: number) => {
      const r = list.current!.children[placed.indexOf(open[k])].getBoundingClientRect();
      return r.top + r.height / 2;
    };
    let over = drag.over;
    while (over < open.length - 1 && finger.current > middle(over + 1)) over++;
    if (over === drag.over) while (over > 0 && finger.current < middle(over - 1)) over--;
    if (over !== drag.over) setDrag({ ...drag, over });
  }
  const latest = useRef(follow);
  latest.current = follow;

  function drop() {
    edge.current?.stop();
    if (!drag) return;
    setOrder(placed);
    setDrag(null);
  }

  /** Saves the new order as new times, onto the trip as it is now; Undo puts the old times back. */
  async function save() {
    if (!changed) return onClose();
    setBusy(true);
    try {
      const undo = await setTimes(trip.id, day, newTimes(original, order));
      onClose();
      toast(`New order saved for Day ${day}`, { label: "Undo", run: () => void undo() });
    } catch (e) {
      toastError(`Couldn't save: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  /** Moves the ticked stops to another day (same times), after saving any new order here. Undo takes back both. */
  async function moveSelected(to: number) {
    setBusy(true);
    const ids = selected.slice();
    try {
      const undo = changed ? [await setTimes(trip.id, day, newTimes(original, order))] : [];
      for (const id of ids) undo.push(await moveStopToDay(trip.id, id, to, docs));
      onClose();
      toast(`Moved ${ids.length} ${ids.length === 1 ? "stop" : "stops"} to Day ${to}`, { label: "Undo", run: () => void undoAll(undo)() });
    } catch (e) {
      toastError(`Couldn't save: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const otherDays = trip.days.map((_, i) => i + 1).filter((n) => n !== day);

  return (
    <Sheet
      open
      onClose={onClose}
      guard
      dirty={changed}
      title={
        <span className="pl-sht">
          Move several stops
          <small>{sayDay(dayDate(trip, day))}</small>
        </span>
      }
      footer={
        selected.length > 0 ? (
          <div className="space-y-2">
            <p className="pl-p !text-ink font-bold">
              Move {selected.length} {selected.length === 1 ? "stop" : "stops"} to
            </p>
            <div className="pl-ady no-scrollbar !-mx-5 !px-5 !pb-1" style={{ "--pl-n": Math.min(4.5, Math.max(3, otherDays.length)) } as React.CSSProperties}>
              {otherDays.map((n) => (
                <button key={n} type="button" disabled={busy} onClick={() => void moveSelected(n)} aria-label={`Day ${n}, ${sayDay(dayDate(trip, n))}`}>
                  {weekdayOf(dayDate(trip, n))}
                  <b>{dateOf(dayDate(trip, n))}</b>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <PaperButton tone="navy" className="w-full" onClick={() => void save()} loading={busy}>
            {changed ? "Save new order" : "Close"}
          </PaperButton>
        )
      }
    >
      <p className="pl-p -mt-1">{otherDays.length ? "Tick stops to put them on another day together. " : ""}To change the order, drag a stop by its grip or use the arrows: the day keeps its times.</p>
      <div ref={list} onPointerMove={onMove} onPointerUp={drop} onPointerCancel={() => (edge.current?.stop(), setDrag(null))} className={cn("relative", drag && "touch-none select-none")} role="list" aria-label={`Stops on Day ${day}`}>
        {placed.map((s) => {
          const isDragged = drag?.id === s.id;
          const sel = selected.includes(s.id);
          const problem = trouble.find((t) => t.stop.id === s.id);
          const name = stopPlace(s, en);
          const at = movable(placed, stays).indexOf(s);
          const go = (by: number) => setOrder(movedOrder(order, s.id, at + by, stays));
          return (
            <div
              key={s.id}
              role="listitem"
              className={cn("pl-many", isDragged ? "bg-orbit-50 shadow-lg" : sel ? "bg-gold-50" : "")}
            >
              <button
                type="button"
                onClick={() => setSelected(sel ? selected.filter((x) => x !== s.id) : [...selected, s.id])}
                aria-pressed={sel}
                aria-label={`Select ${name}`}
                className="w-11 h-11 -ml-2 flex items-center justify-center shrink-0"
              >
                <span className={cn("w-6 h-6 rounded-md flex items-center justify-center", sel ? "bg-orbit-600 text-white" : "border-2 border-control bg-card")}>
                  {sel && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} />}
                </span>
              </button>
              <span className="pl-many-n">
                <span className="pl-tm">{fmtTime(s.time)}</span>
                <span className="block t-body !leading-tight font-bold text-ink [overflow-wrap:anywhere]">{name}</span>
                {problem && <span className="block t-label font-semibold text-danger">{problem.missed ? "Closed by then" : "Closes too soon"}</span>}
                {stays.has(s.id) && !problem && <span className="block t-label font-medium text-muted">Fixed time</span>}
              </span>
              {at < 0 ? (
                <span role="img" aria-label="Fixed time, it stays here" className="w-10 h-12 flex items-center justify-center text-muted shrink-0">
                  <Icon name="lock" className="w-5 h-5" strokeWidth={1.9} />
                </span>
              ) : (
                <span className="pl-many-go">
                  <button type="button" disabled={at === 0} onClick={() => go(-1)} aria-label={`Move ${name} up`} className="w-11 h-11 -mx-0.5 flex items-center justify-center text-orbit-700 disabled:opacity-45 shrink-0">
                    <Icon name="chevronDown" className="w-[18px] h-[18px] rotate-180" strokeWidth={2.4} />
                  </button>
                  <button type="button" disabled={at === free.length - 1} onClick={() => go(1)} aria-label={`Move ${name} down`} className="w-11 h-11 -mx-0.5 flex items-center justify-center text-orbit-700 disabled:opacity-45 shrink-0">
                    <Icon name="chevronDown" className="w-[18px] h-[18px]" strokeWidth={2.4} />
                  </button>
                  <span
                    onPointerDown={(e) => start(e, s.id, at)}
                    aria-hidden
                    className="w-10 h-12 flex items-center justify-center text-muted cursor-grab touch-none shrink-0"
                  >
                    <LineIcon name="grip" className="w-5 h-5" />
                  </span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      {stays.size > 0 && <p className="pl-p mt-2">{LOCKED_SAYS}</p>}
      <ClosingTrouble list={trouble} en={en} />
    </Sheet>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { TIGHT_MIN } from "@/lib/cutoff";
import { fmtTime, minutesOf } from "@/lib/dates";
import { closingMin } from "@/lib/dayTimes";
import { mapsDirectionsUrl, type dayRoute, type LegInfo } from "@/lib/geo";
import { movable, movedOrder, newTimes } from "@/lib/planOrder";
import { missedCutoffs } from "@/lib/reorder";
import { stopNote, stopPlace } from "@/lib/planText";
import type { PlacePhoto } from "@/lib/placePhoto";
import { chipParts, chipToneFor, VAULT_STYLE } from "@/lib/theme";
import { legMode, travelChip } from "@/lib/travel";
import type { Stop, StopChip, TripDoc } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { SwipeDone } from "../SwipeDone";
import { NO_DOCS, type PlanActs } from "./acts";
import { legWords } from "./legWords";
import { LineIcon, StopPic } from "./StopPic";

export interface DayStopsProps {
  dayNum: number;
  stops: Stop[];
  route: ReturnType<typeof dayRoute>;
  /** The stop on the ticket: it wears the gold ring */
  nextId: string | null;
  isToday: boolean;
  /** Today: the clock where the trip is */
  nowMin: number | null;
  en: boolean;
  canEdit: boolean;
  sorting: boolean;
  docsByStop: Map<string, TripDoc[]>;
  photoOf: (s: Stop) => PlacePhoto | null;
  own: Map<string, string>;
  acts: PlanActs;
  /** Save a new order (new times by stop id), and say where the moved stop is now */
  onOrder: (day: number, moved: Stop, times: Record<string, string>) => void;
}

/** A finger held on a stop opens its sheet too, as before; the tap that ends the hold does nothing more */
function useHold(open: (s: Stop) => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean } | null>(null);
  const drop = () => {
    if (press.current && !press.current.fired) {
      clearTimeout(press.current.timer);
      press.current = null;
    }
  };
  useEffect(() => () => drop(), []);
  return {
    tap: (s: Stop) => {
      if (press.current?.fired) press.current = null;
      else open(s);
    },
    on: (s: Stop) => ({
      onPointerDown: (e: ReactPointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const p = { x: e.clientX, y: e.clientY, fired: false, timer: setTimeout(() => ((p.fired = true), open(s)), 450) };
        press.current = p;
      },
      onPointerMove: (e: ReactPointerEvent) => {
        const p = press.current;
        if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) drop();
      },
      onPointerUp: drop,
      onPointerCancel: drop,
      onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
    }),
  };
}

/** A day's stops, one under the other, with the way between them. In `sorting` the open ones wear a grip. */
export function DayStops(p: DayStopsProps) {
  const { stops, sorting, en, dayNum } = p;
  const hold = useHold((s) => p.acts.openStop(s, dayNum));
  const drag = useDragOrder(p);
  const list = drag.stops;
  // In a new order each stop has a new time: the ones that would now be reached after they close
  const missed = useMemo(() => (sorting ? missedCutoffs(list).filter((s) => !s.done) : []), [sorting, list]);
  return (
    <>
      <ol ref={drag.box}>
        {list.map((stop, i) => (
          <li key={stop.id} data-stop={stop.id} data-open-stop={sorting && !stop.done ? "" : undefined} className={cn("pl-stp", stop.done && "pl-over", stop.id === p.nextId && "pl-next")}>
            <Row {...p} stop={stop} next={list[i + 1]} hold={hold} grip={sorting && !stop.done ? drag.grip(stop) : null} />
            {!sorting && i < list.length - 1 && <Way from={stop} to={list[i + 1]} leg={p.route.legs[i]} before={p.route.legs[i - 1]} {...p} />}
          </li>
        ))}
      </ol>
      {missed.length > 0 && (
        <p role="alert" className="pl-wrn pl-wrn-in">
          <span>
            {missed.map((m) => `${stopPlace(m, en)} would be at ${fmtTime(m.time)}, after it closes at ${fmtTime(m.closesAt!)}.`).join(" ")} Move it earlier, or to another day.
          </span>
        </p>
      )}
    </>
  );
}

function Row({ stop, next, dayNum, isToday, nowMin, en, canEdit, sorting, docsByStop, photoOf, own, acts, nextId, hold, grip }: DayStopsProps & { stop: Stop; next: Stop | undefined; hold: ReturnType<typeof useHold>; grip: ReactNode }) {
  const place = stopPlace(stop, en);
  const note = stopNote(stop, en);
  const docs = docsByStop.get(stop.id) ?? NO_DOCS;
  // "Car" on a stop says how the group gets to the next one: it goes on the line between them
  const ride = travelChip(stop.chips);
  const onward = ride && next && legMode(stop, next) === ride.mode ? ride.chip : null;
  const chips = (stop.chips ?? []).filter((c) => c !== onward && !(stop.closesAt && /^(?:⏰\s*)?closes\b/i.test(c.text)));
  // The closing time stands beside the stop's own, unless its note already says it
  const closes = stop.closesAt ? closingMin(stop) : null;
  const said = stop.closesAt ? `${note} ${chips.map((c) => c.text).join(" ")}`.includes(fmtTime(stop.closesAt).replace(/\s?[AP]M$/, "")) : false;
  const tight = closes !== null && !stop.done && closes - Math.max(minutesOf(stop.time), isToday ? (nowMin ?? 0) : 0) < TIGHT_MIN;
  return (
    <>
      {/* On the live day a stop can be swiped right to mark it done (the circle does the same) */}
      <SwipeDone enabled={canEdit && isToday && !stop.done && !sorting} hint={isToday && stop.id === nextId} onDone={() => acts.toggleDone(stop)}>
        <div className="pl-row">
          <button type="button" className="pl-sb select-none" onClick={() => hold.tap(stop)} {...(sorting ? {} : hold.on(stop))}>
            <span className="pl-im">
              <StopPic stop={stop} photo={photoOf(stop)} own={own.get(stop.id)} />
            </span>
            <span>
              <span className="pl-tm">{fmtTime(stop.time)}</span>
              {stop.closesAt && (!said || tight) && <span className={cn("pl-shut", tight && "pl-shut-bad")}>closes {fmtTime(stop.closesAt)}</span>}
              <b>{place}</b>
              {note && <small>{note}</small>}
            </span>
          </button>
          {grip ?? (
            <button type="button" className="pl-ck" onClick={() => acts.toggleDone(stop)} aria-label={stop.done ? `Mark ${place} not done` : `Mark ${place} done`} aria-pressed={!!stop.done} disabled={!canEdit}>
              <i>
                <Icon name="check" strokeWidth={3} />
              </i>
            </button>
          )}
        </div>
      </SwipeDone>
      {!sorting && (chips.length > 0 || docs.length > 0) && (
        <div className="pl-ex">
          {chips.length > 0 && <Tags chips={chips} />}
          {docs.map((d) => (
            <button key={d.id} type="button" onClick={() => acts.viewDoc(d)} className="pl-doc">
              <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-4 h-4 shrink-0" strokeWidth={2} />
              <span className="min-w-0">{d.title}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** A stop's tags in one quiet line: warnings keep their colour. The way onward ("Car") is on the line below instead. */
function Tags({ chips }: { chips: StopChip[] }) {
  return (
    <span className="w-full">
      {chips.map((c, i) => {
        const tone = c.tone ?? chipToneFor(c.text);
        const { icon, label } = chipParts(c.text);
        return (
          <span key={i} className={cn(tone === "rose" ? "text-danger" : tone === "amber" ? "text-gold-800" : "")}>
            {i > 0 && <span className="text-muted">, </span>}
            {/* a short tag ("Dress code") stays on one line */}
            <span className={cn(label.trim().length <= 18 && "whitespace-nowrap")}>
              {icon && <Icon name={icon} className="inline w-3.5 h-3.5 -mt-0.5 mr-1" strokeWidth={2.2} />}
              {label.trim()}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** How far to the next stop, on the dotted line between the two: a tap opens the way there. A distance that can't be right for the times asks to check the pin instead. */
function Way({ from, to, leg, before, dayNum, en, canEdit, acts }: DayStopsProps & { from: Stop; to: Stop; leg: LegInfo | null | undefined; before: LegInfo | null | undefined }) {
  const unit = useDistanceUnit();
  const words = legWords(from, to, leg, unit);
  // Which pin to check: when the ways on both sides of this stop look wrong, it's this stop's pin; otherwise the next one's
  const pinOf = before?.suspect ? from : to;
  if (leg?.suspect && canEdit)
    return (
      <div className="pl-km">
        {words && `${words}, `}
        <button type="button" onClick={() => acts.editStop(pinOf, dayNum, { pin: true })} aria-label={`Check the map pin of ${stopPlace(pinOf, en)}: the distance doesn't fit the times`}>
          Check pin
        </button>
      </div>
    );
  return (
    <div className="pl-km">
      <a href={mapsDirectionsUrl(from, to, legMode(from, to))} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${stopPlace(to, en)}${words ? `, ${words}` : ""}`}>
        {words || "Directions"}
      </a>
    </div>
  );
}

/**
 * Drag a stop by its grip, or move it with the arrow keys. The day keeps its times; the stops change places
 * (lib/planOrder.ts). The rows make room with transforms only, and each drop is saved at once, with Undo.
 */
function useDragOrder({ stops: saved, sorting, dayNum, en, onOrder }: DayStopsProps) {
  const box = useRef<HTMLOListElement>(null);
  // The new order shows at once, until the saved plan catches up with it
  const [held, setHeld] = useState<Stop[] | null>(null);
  useEffect(() => setHeld(null), [saved, sorting]);
  const stops = held ?? saved;
  const g = useRef<{ row: HTMLElement; rows: HTMLElement[]; tops: number[]; from: number; to: number; y: number; h: number } | null>(null);
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    box.current?.querySelector<HTMLElement>(`[data-grip="${CSS.escape(refocus.current)}"]`)?.focus();
    refocus.current = null;
  }, [stops]);

  function move(id: string, to: number): boolean {
    const next = movedOrder(stops, id, to);
    if (next === stops) return false;
    setHeld(next);
    onOrder(dayNum, next.find((s) => s.id === id)!, newTimes(stops, next));
    return true;
  }
  const clear = () => {
    const d = g.current;
    g.current = null;
    if (!d) return null;
    for (const r of d.rows) {
      r.style.transform = "";
      r.classList.remove("pl-sl", "pl-up");
    }
    return d;
  };
  function down(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const row = e.currentTarget.closest<HTMLElement>("[data-open-stop]");
    const rows = [...(box.current?.querySelectorAll<HTMLElement>("[data-open-stop]") ?? [])];
    if (!row || rows.length < 2) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    const at = rows.indexOf(row);
    g.current = { row, rows, tops: rows.map((r) => r.offsetTop + r.offsetHeight / 2), from: at, to: at, y: e.clientY, h: row.offsetHeight };
    row.classList.add("pl-up");
    for (const r of rows) if (r !== row) r.classList.add("pl-sl");
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function drag(e: ReactPointerEvent) {
    const d = g.current;
    if (!d) return;
    const dy = e.clientY - d.y;
    d.row.style.transform = `translateY(${dy}px) scale(1.02)`;
    // The place whose middle the dragged row's middle has reached
    const mid = d.tops[d.from] + dy;
    let to = d.from;
    while (to < d.rows.length - 1 && mid > (d.tops[to] + d.tops[to + 1]) / 2) to++;
    while (to > 0 && mid < (d.tops[to] + d.tops[to - 1]) / 2) to--;
    d.to = to;
    d.rows.forEach((r, k) => {
      if (r !== d.row) r.style.transform = k > d.from && k <= to ? `translateY(${-d.h}px)` : k < d.from && k >= to ? `translateY(${d.h}px)` : "";
    });
  }
  const grip = (stop: Stop) => {
    const name = stopPlace(stop, en);
    return (
      <button
        type="button"
        className="pl-hdl"
        data-grip={stop.id}
        aria-label={`Move ${name}, now at ${fmtTime(stop.time)}. Use the up and down arrow keys, or drag`}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={() => {
          const d = clear();
          if (d && d.to !== d.from) move(stop.id, d.to);
        }}
        onPointerCancel={clear}
        onKeyDown={(e: KeyboardEvent) => {
          const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
          if (!by) return;
          e.preventDefault();
          refocus.current = stop.id;
          if (!move(stop.id, movable(stops).findIndex((s) => s.id === stop.id) + by)) refocus.current = null;
        }}
      >
        <LineIcon name="grip" />
      </button>
    );
  };
  return { box, stops, grip };
}

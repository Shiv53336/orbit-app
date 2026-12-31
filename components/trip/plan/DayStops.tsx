"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { closingSaid, saysClosingTime } from "@/lib/closingWords";
import { closingAlert } from "@/lib/cutoff";
import { fmtTime } from "@/lib/dates";
import { settledLeg } from "@/lib/dayNumbers";
import { fmtKm, mapsDirectionsUrl, type dayRoute, type LegInfo } from "@/lib/geo";
import { clock as clockOf, toMin } from "@/lib/dayTimes";
import { fmtClimbTime } from "@/lib/track";
import { closingTrouble, fixedStops, movable, movedOrder, newTimes, staying } from "@/lib/planOrder";
import { oneLine } from "@/lib/homeTrip";
import { stopNote, stopPlace } from "@/lib/planText";
import { chipParts, chipToneFor, VAULT_STYLE } from "@/lib/theme";
import { legMode, travelChip } from "@/lib/travel";
import { going, isSkipped } from "@/lib/skipped";
import type { Stop, StopChip, TripDoc } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { edgeScroll } from "../../ui/edgeScroll";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { SwipeDone } from "../SwipeDone";
import { NO_DOCS, type PlanActs } from "./acts";
import { Held } from "./Held";
import { legWords } from "./legWords";
import { LineIcon, StopPic } from "./StopPic";

export interface DayStopsProps {
  dayNum: number;
  stops: Stop[];
  route: ReturnType<typeof dayRoute>;
  /** Its roads are being fetched: a guessed distance waits for them */
  roadsComing: boolean;
  /** The stop on the ticket: it wears the gold ring */
  nextId: string | null;
  isToday: boolean;
  /** Today: the clock where the trip is */
  nowMin: number | null;
  en: boolean;
  canEdit: boolean;
  sorting: boolean;
  docsByStop: Map<string, TripDoc[]>;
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
  // In a new order each stop has a new time: the ones that would close on the group now. Each drop is saved at once,
  // so what counts as new is what differs from the day as it was when the reordering began.
  const [began, setBegan] = useState<Stop[] | null>(null);
  if (sorting !== !!began) setBegan(sorting ? stops : null);
  const trouble = useMemo(() => (began ? closingTrouble(began, list.filter((s) => !s.done)) : []), [began, list]);
  const locked = useMemo(() => (sorting ? [...fixedStops(stops)].filter((id) => !stops.find((s) => s.id === id)?.done) : []), [sorting, stops]);
  const free = sorting ? movable(stops).length : 0;
  // The way runs past a skipped stop, from the one before it to the one after: `route` knows the others only
  const on = useMemo(() => going(list), [list]);
  const at = useMemo(() => new Map(on.map((s, i) => [s.id, i])), [on]);
  /** The line under a stop: how far the next one is, or only the dots while a skipped stop is in between */
  const way = (i: number) => {
    const to = list[i + 1];
    if (!to) return null;
    const n = at.get(to.id);
    if (!n) return <div className="pl-km" aria-hidden />;
    return <Way from={on[n - 1]} to={to} leg={p.route.legs[n - 1]} drive={p.route.drives.find((d) => d.from === n - 1)} pin={pinAfter(n - 1)} {...p} />;
  };
  /** The pin to check on the line under the stop at `n`: each wrong one once, on the way to it, or on the way from it when the day starts there */
  const pinAfter = (n: number): Stop | null => {
    const wrong = (s: Stop | undefined) => !!s && p.route.wrong.includes(s.id);
    return wrong(on[n + 1]) ? on[n + 1] : n === 0 && wrong(on[0]) ? on[0] : null;
  };
  /** The line says how the group travels only beside a distance; without one "Car" stays a tag of the stop */
  const told = (s: Stop): boolean => {
    const n = at.get(s.id);
    const leg = n === undefined ? null : p.route.legs[n];
    return (!!leg && !leg.suspect) || p.route.drives.some((d) => d.from === n);
  };
  return (
    <>
      <ol ref={drag.box}>
        {list.map((stop, i) => (
          <li key={stop.id} data-stop={stop.id} data-open-stop={sorting && !stop.done && !locked.includes(stop.id) ? "" : undefined} className={cn("pl-stp", stop.done && "pl-over", isSkipped(stop) && "pl-out", stop.id === p.nextId && "pl-next")}>
            <Row {...p} stop={stop} next={at.has(stop.id) ? on[at.get(stop.id)! + 1] : undefined} told={told(stop)} hold={hold} grip={!sorting || stop.done ? null : locked.includes(stop.id) ? <Lock time={stop.time} /> : drag.grip(stop)} />
            {!sorting && way(i)}
          </li>
        ))}
      </ol>
      {locked.length > 0 && <p className="pl-p my-2.5">{free > 1 ? LOCKED_SAYS : "A stop with a lock has a fixed time, so there is no order to change here. Tap it to change that."}</p>}
      <ClosingTrouble list={trouble} en={en} className="pl-wrn-in" />
    </>
  );
}

/** Under a day being reordered that has a stop with a fixed time */
export const LOCKED_SAYS = "A stop with a lock has a fixed time and stays where it is.";

/** In place of the grip: this stop's time is not the group's to change */
function Lock({ time }: { time: string }) {
  return (
    <span className="pl-hdl pl-lock" role="img" aria-label={`Fixed time, stays at ${fmtTime(time)}`} title={`Fixed time, stays at ${fmtTime(time)}`}>
      <Icon name="lock" className="w-5 h-5" strokeWidth={1.9} />
    </span>
  );
}

/** What a new order breaks at places that close, for a day's own list and for "Move several stops" */
export function ClosingTrouble({ list, en, className }: { list: ReturnType<typeof closingTrouble>; en: boolean; className?: string }) {
  if (!list.length) return null;
  const at = (time: string) => oneLine(fmtTime(time));
  return (
    <p role="alert" className={cn("pl-wrn", className)}>
      <span>
        {list.map(({ stop, missed }) => `${stopPlace(stop, en)} would be at ${at(stop.time)}${missed ? `, after it closes at ${at(stop.closesAt!)}` : `. It closes at ${at(stop.closesAt!)}, before you'd be done`}.`).join(" ")} Move {list.length > 1 ? "them" : "it"} earlier, or to another day.
      </span>
    </p>
  );
}

function Row({ stop, next, told, dayNum, isToday, nowMin, en, canEdit, sorting, docsByStop, acts, nextId, hold, grip }: DayStopsProps & { stop: Stop; next: Stop | undefined; /** The line under it says how the group travels on */ told: boolean; hold: ReturnType<typeof useHold>; grip: ReactNode }) {
  const place = stopPlace(stop, en);
  const note = stopNote(stop, en);
  const skipped = isSkipped(stop);
  const docs = docsByStop.get(stop.id) ?? NO_DOCS;
  // "Car" on a stop says how the group gets to the next one: it goes on the line between them
  const ride = travelChip(stop.chips);
  const onward = ride && told && next && legMode(stop, next) === ride.mode ? ride.chip : null;
  const chips = (stop.chips ?? []).filter((c) => c !== onward && !(stop.closesAt && saysClosingTime(c.text)));
  // The closing time stands beside the stop's own, unless its note already says it
  const said = !!stop.closesAt && [note, ...chips.map((c) => c.text)].some((t) => closingSaid(t, stop.closesAt!));
  const tight = closingAlert(stop, isToday ? nowMin : null);
  // How long the group stays, while it ends the same day
  const stay = stop.stayMin && toMin(stop.time) + stop.stayMin < 24 * 60 ? stop.stayMin : 0;
  return (
    <>
      {/* On the live day a stop can be swiped right to mark it done (the circle does the same) */}
      <SwipeDone enabled={canEdit && isToday && !stop.done && !sorting} hint={isToday && stop.id === nextId} onDone={() => acts.toggleDone(stop)}>
        <div className="pl-row">
          <button type="button" className="pl-sb select-none" onClick={() => hold.tap(stop)} {...(sorting ? {} : hold.on(stop))}>
            <span className="pl-im">
              <StopPic stop={stop} />
            </span>
            <span>
              <span className="pl-tm">
                {skipped ? "Skipped" : oneLine(fmtTime(stop.time))}
                {!skipped && stay > 0 && ` to ${oneLine(fmtTime(clockOf(toMin(stop.time) + stay)))}`}
              </span>
              {stop.closesAt && !skipped && (!said || tight) && <span className={cn("pl-shut", tight && "pl-shut-bad")}>closes {oneLine(fmtTime(stop.closesAt))}</span>}
              <b>{place}</b>
              {note && <small>{note}</small>}
            </span>
          </button>
          {grip ??
            (skipped ? null : canEdit ? (
              <button type="button" className="pl-ck" onClick={() => acts.toggleDone(stop)} aria-label={stop.done ? `Mark ${place} not done` : `Mark ${place} done`} aria-pressed={!!stop.done}>
                <i>
                  <Icon name="check" strokeWidth={3} />
                </i>
              </button>
            ) : (
              // Someone who can't tick sees what is done, and no empty circle that does nothing
              stop.done && (
                <span className="pl-ck pl-ck-on" role="img" aria-label="Done">
                  <i>
                    <Icon name="check" strokeWidth={3} />
                  </i>
                </span>
              )
            ))}
        </div>
      </SwipeDone>
      {!sorting && ((skipped && canEdit) || chips.length > 0 || docs.length > 0) && (
        <div className="pl-ex">
          {skipped && canEdit && (
            <button type="button" className="pl-doc pl-back" onClick={() => acts.putBack(stop)} aria-label={`Put ${place} back in the plan`}>
              Put it back
            </button>
          )}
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

/**
 * How far to the next stop, on the dotted line between the two: a tap opens the way there. Only a distance stands here;
 * when none is known the line stays empty. A pin that can't be right is asked about once, on a button that looks like one.
 */
function Way({ from, to, leg, drive, pin, dayNum, en, canEdit, roadsComing, acts }: DayStopsProps & { from: Stop; to: Stop; leg: LegInfo | null | undefined; /** The plan's own drive that starts here and runs past the next stop */ drive: { km: number; minutes: number } | undefined; pin: Stop | null }) {
  const unit = useDistanceUnit();
  const known = !!leg && !leg.suspect;
  // Its road is being fetched: the line keeps the room the distance will take
  const wait = roadsComing && !drive && known && !settledLeg(leg, from, to);
  const words = drive && from.drive ? `${fmtKm(drive.km, false, unit)}${drive.minutes ? `, ${fmtClimbTime(drive.minutes)}` : ""} to ${from.drive.to}` : known ? legWords(from, to, wait ? { ...leg, estimated: false } : leg, unit) : "";
  const url = words && !wait ? mapsDirectionsUrl(from, to, legMode(from, to)) : null;
  const check = pin && canEdit && !drive;
  return (
    <div className="pl-km" aria-hidden={(!words || wait) && !check ? true : undefined}>
      {check ? (
        <button type="button" className="pl-pin" onClick={() => acts.editStop(pin, dayNum, { pin: true })} aria-label={`Check the map pin of ${stopPlace(pin, en)}: the distance doesn't fit the times`}>
          <Icon name="pin" strokeWidth={2.2} />
          Check pin
        </button>
      ) : url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${stopPlace(to, en)}, ${words}`}>
          {words}
        </a>
      ) : (
        <Held wait={wait}>{words}</Held>
      )}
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
  const g = useRef<{ row: HTMLElement; rows: HTMLElement[]; tops: number[]; from: number; to: number; y: number; at: number; gap: (k: number) => number; scroller: HTMLElement | null; scrolled: number; edge: ReturnType<typeof edgeScroll> | null } | null>(null);
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    box.current?.querySelector<HTMLElement>(`[data-grip="${CSS.escape(refocus.current)}"]`)?.focus();
    refocus.current = null;
  }, [stops]);

  // Which stops stay is the saved day's to say: a new order can put another stop before a train
  const stays = useMemo(() => staying(saved), [saved]);
  function move(id: string, to: number): boolean {
    const next = movedOrder(stops, id, to, stays);
    if (next === stops) return false;
    setHeld(next);
    onOrder(dayNum, next.find((s) => s.id === id)!, newTimes(stops, next));
    return true;
  }
  const clear = () => {
    const d = g.current;
    g.current = null;
    if (!d) return null;
    d.edge?.stop();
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
    const tops = rows.map((r) => r.offsetTop + r.offsetHeight / 2);
    // How far row k moves to make room, towards the dragged row's old place: past a finished or fixed stop between them
    // when there is one
    const gap = (k: number) => {
      const beside = k > at ? k - 1 : k + 1;
      const touch = k > at ? rows[k].previousElementSibling === rows[beside] : rows[k].nextElementSibling === rows[beside];
      return touch ? (k > at ? -1 : 1) * row.offsetHeight : tops[beside] - tops[k];
    };
    // A stop held at the edge of the screen takes the page along: the bar with Days, Map and Notes covers its top, the tabs its foot
    const scroller = row.closest<HTMLElement>("main");
    const foot = document.querySelector('nav[aria-label="Trip sections"]')?.getBoundingClientRect();
    const box_ = scroller?.getBoundingClientRect();
    const covered = { top: 120, bottom: foot && box_ && foot.top > box_.top + box_.height / 2 ? Math.max(0, box_.bottom - foot.top) : 0 };
    g.current = { row, rows, tops, from: at, to: at, y: e.clientY, at: e.clientY, gap, scroller, scrolled: scroller?.scrollTop ?? 0, edge: scroller && edgeScroll(scroller, follow, covered) };
    row.classList.add("pl-up");
    for (const r of rows) if (r !== row) r.classList.add("pl-sl");
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function drag(e: ReactPointerEvent) {
    const d = g.current;
    if (!d) return;
    d.at = e.clientY;
    d.edge?.drag(e.clientY);
    follow();
  }
  /** The row under the finger, and the others making room, after the finger moved or the page did */
  function follow() {
    const d = g.current;
    if (!d) return;
    const dy = d.at - d.y + (d.scroller?.scrollTop ?? 0) - d.scrolled;
    d.row.style.transform = `translateY(${dy}px) scale(1.02)`;
    // The place whose middle the dragged row's middle has reached
    const mid = d.tops[d.from] + dy;
    let to = d.from;
    while (to < d.rows.length - 1 && mid > (d.tops[to] + d.tops[to + 1]) / 2) to++;
    while (to > 0 && mid < (d.tops[to] + d.tops[to - 1]) / 2) to--;
    d.to = to;
    d.rows.forEach((r, k) => {
      if (r !== d.row) r.style.transform = (k > d.from && k <= to) || (k < d.from && k >= to) ? `translateY(${d.gap(k)}px)` : "";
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
          if (!move(stop.id, movable(stops, stays).findIndex((s) => s.id === stop.id) + by)) refocus.current = null;
        }}
      >
        <LineIcon name="grip" />
      </button>
    );
  };
  return { box, stops, grip };
}

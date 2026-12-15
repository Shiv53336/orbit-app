"use client";

import { notifyTrip } from "@/lib/push";
import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { latestSafeExit, liveDelay, ruleSuggestions, shiftPlan, type LateFix, type LateSuggestion, type Level } from "@/lib/cutoff";
import { aiLateAdvice } from "@/lib/late/ai";
import { openUnlock } from "@/lib/paywall";
import { tripHasPro } from "@/lib/plans";
import { withTimes } from "@/lib/reorder";
import { dayDate, fmtCountdown, fmtDateRange, fmtDuration, fmtMinutes, fmtMonthDay, fmtTime, fmtWeekdayDay, fmtWeekdayMonthDay, minutesOf, sortStops, stopStatuses, tripEndISO, tripPhase } from "@/lib/dates";
import { dayRoute, fmtKm, mapsDirectionsUrl, mapsPlaceUrl, nearestKnownCoords, parseLatLng, searchPlaces, type PlaceHit } from "@/lib/geo";
import { hhmm, nudgeTime, suggestTime } from "@/lib/stopTime";
import { useNow, useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { currentTrip, deleteStop, linkDoc, linksOf, moveStopToDay, patchStop, patchStopNow, restoreStop, saveStop } from "@/lib/ops";
import { switchTab } from "@/lib/router";
import { repo } from "@/lib/repo";
import { chipToneFor, VAULT_STYLE } from "@/lib/theme";
import type { Day, Destination, LatLng, Stop, StopChip, TripDoc } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { useTripPlace } from "@/lib/usePlacePhotos";
import { destinationRange } from "@/lib/destinations";
import { PlanArt } from "../ui/EmptyArt";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { DocSheet } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { PlacePicker } from "./PlacePicker";
import { ReorderSheet } from "./ReorderSheet";
import { dayStay, dayTitle, editedDay, keptEnglish, stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { Chips, FilterPill, stopChips } from "./parts";
import { useTripData } from "./TripContext";

/** Stops a day card shows before "Show more". */
const PREVIEW_STOPS = 3;
/** The title a new day gets ("Day 4 Highlights"): the DAY 4 chip already says it. */
const DEFAULT_TITLE = /^Day \d+ Highlights$/;

export function ScheduleView({ onMap, onImport }: { onMap: (day: number) => void; onImport: () => void }) {
  const { trip, user, docs } = useTripData();
  const [en] = usePlanEnglish(trip);
  const now = useNow();
  const [ui, setUI] = useTripUI(trip.id);
  const [stopEdit, setStopEdit] = useState<{ stop: Stop | null; day: number } | null>(null);
  const [dayEdit, setDayEdit] = useState<number | null>(null);
  const [cutoffDay, setCutoffDay] = useState<number | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [editDoc, setEditDoc] = useState<TripDoc | null>(null);
  const [actionsFor, setActionsFor] = useState<{ stop: Stop; day: number } | null>(null);
  const [reorderDay, setReorderDay] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // Long-press a stop for its quick actions (the ⋯ button does the same, for everyone)
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean } | null>(null);
  const longPress = (open: () => void) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const p = { x: e.clientX, y: e.clientY, fired: false, timer: setTimeout(() => {
        p.fired = true;
        open();
      }, 450) };
      press.current = p;
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const p = press.current;
      if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) {
        clearTimeout(p.timer);
        press.current = null;
      }
    },
    onPointerUp: () => {
      const p = press.current;
      if (p && !p.fired) {
        clearTimeout(p.timer);
        press.current = null;
      }
    },
    onPointerCancel: () => {
      if (press.current) clearTimeout(press.current.timer);
      press.current = null;
    },
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  });
  /** A tap that ends a long-press doesn't also open the editor */
  function tapStop(stop: Stop, dayNum: number) {
    if (press.current?.fired) {
      press.current = null;
      return;
    }
    setStopEdit({ stop, day: dayNum });
  }
  // An empty plan for a trip named after a place can start from a list of places to see there
  const online = useOnline();
  const empty = trip.days.every((d) => !d.stops.length);
  // The place the trip is named after: the empty plan's list, and "Pick places nearby" when a day has no pins yet
  const place = useTripPlace(trip.name, online);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (!ui.pickPlaces || !place) return;
    setUI({ pickPlaces: false });
    if (empty) setPicking(true);
  }, [ui.pickPlaces, place, empty, setUI]);

  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;
  const total = trip.days.length;
  // A trip to several places: each day says where it is, and each place's first day offers places to see there
  const stays = useMemo(() => {
    const list = trip.destinations ?? [];
    if (list.length < 2) return [];
    return list
      .map((d, i) => ({ d, range: destinationRange(d, total, i === list.length - 1) }))
      .filter((x): x is { d: Destination; range: { from: number; to: number } } => !!x.range);
  }, [trip.destinations, total]);
  const stayOf = (n: number) => stays.find((x) => n >= x.range.from && n <= x.range.to);
  /** The "Pick places" list that's open: around a place of the trip or a day, adding to its days */
  const [pickFor, setPickFor] = useState<{ title: string; at: LatLng; range: { from: number; to: number } } | null>(null);
  /** Where "Pick places nearby" centres for a day: its place, else the last pinned stop up to it, else the trip's name */
  function nearbyFor(n: number): { title: string; at: LatLng } | null {
    const st = stayOf(n);
    if (st?.d.coords) return { title: st.d.name, at: st.d.coords };
    const pinned = nearestKnownCoords(trip.days, n - 1);
    if (pinned) return { title: st?.d.name ?? `Day ${n}`, at: pinned };
    return place ? { title: place.title, at: place.at } : null;
  }
  function jumpTo(n: number) {
    if (only !== null) setUI({ day: "all" });
    setTimeout(() => list.current?.querySelector(`[data-day="${n}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  }
  /** A day pill shows just that day; "All" (or nothing picked) shows every day card. */
  const only: number | null = typeof ui.day === "number" ? Math.min(total, Math.max(1, ui.day)) : null;
  const shown = only !== null ? [only] : trip.days.map((_, i) => i + 1);
  /** Long days show their first stops; "Show more" opens the rest. Today and a picked day open fully. */
  const [expanded, setExpanded] = useState<number[]>([]);
  const pills = useRef<HTMLDivElement>(null);

  const docsByStop = useMemo(() => {
    const m = new Map<string, TripDoc[]>();
    for (const d of docs) if (d.stopId) m.set(d.stopId, [...(m.get(d.stopId) ?? []), d]);
    return m;
  }, [docs]);

  const nowMin = now.getHours() * 60 + now.getMinutes();

  // The next stop today gets the gold card with Navigate and Running late
  const liveStops = useMemo(() => (today ? sortStops(trip.days[today - 1]?.stops ?? []) : []), [trip.days, today]);
  const liveStatuses = useMemo(() => (today ? stopStatuses(trip, today, { ...trip.days[today - 1], stops: liveStops }, now) : []), [trip, today, liveStops, now]);
  const nowIdx = today ? liveStatuses.indexOf("now") : -1;
  const nextIdx = today ? liveStops.findIndex((s, i) => !s.done && liveStatuses[i] === "upcoming") : -1;
  const heroId = (nowIdx >= 0 && !liveStops[nowIdx].done ? liveStops[nowIdx] : nextIdx >= 0 ? liveStops[nextIdx] : undefined)?.id;

  // The dock's "Add a stop" (trip page) opens the stop sheet here
  useEffect(() => {
    if (ui.addStopDay === null) return;
    setStopEdit({ stop: null, day: Math.min(total, Math.max(1, ui.addStopDay)) });
    setUI({ addStopDay: null });
  }, [ui.addStopDay, total, setUI]);

  // Keep the picked pill in view; during the trip, open on today's card
  useEffect(() => {
    pills.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [only]);
  // Once per session: coming back to the Plan later keeps the person's own scroll position (TabBody)
  useEffect(() => {
    if (ui.landedToday || !today || only !== null || today === 1) return;
    setUI({ landedToday: true });
    setTimeout(() => list.current?.querySelector(`[data-day="${today}"]`)?.scrollIntoView({ block: "start" }), 50);
  }, [today, only, ui.landedToday, setUI]);

  function pickDay(n: number | null) {
    setUI({ day: n === null ? "all" : n });
    list.current?.closest("main")?.scrollTo({ top: 0 });
  }

  /** A tap on a day's header opens or folds it in place (today and a picked day start open) */
  function toggle(dayNum: number) {
    const toggled = expanded.includes(dayNum);
    setExpanded(toggled ? expanded.filter((d) => d !== dayNum) : [...expanded, dayNum]);
    // Folding a long day back up: keep its card on screen instead of leaving you further down the list
    setTimeout(() => list.current?.querySelector(`[data-day="${dayNum}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 400);
  }
  /** The date tile on a day card: "Thu" over "18" */
  function tileOf(n: number): { wd: string; dn: string } {
    const d = dayDate(trip, n);
    return { wd: d.toLocaleDateString("en-US", { weekday: "short" }), dn: String(d.getDate()) };
  }

  const cutoffStops = cutoffDay ? sortStops(trip.days[cutoffDay - 1]?.stops ?? []) : [];

  // Each day's content as text, so a day card re-renders only when its own day changed
  const daySigs = useMemo(() => trip.days.map((d) => JSON.stringify(d)), [trip.days]);
  function shiftNote(n: number): string | null {
    const sh = trip.lastShift;
    if (!sh || sh.day !== n || sh.by === user.id || now.getTime() - sh.at > 12 * 3_600_000) return null;
    const who = trip.members.find((m) => m.userId === sh.by)?.name.split(" ")[0] ?? "Someone";
    return `${who} moved the rest of today by ${fmtDuration(sh.minutes)}`;
  }
  // The latest handlers, behind a stable object: cards see the same `acts` on every render
  const actsNow = useRef<DayActions | null>(null);
  actsNow.current = {
    reorder: (n) => setReorderDay(n),
    addStop: (n) => setStopEdit({ stop: null, day: n }),
    pick: (p) => setPickFor(p),
    cutoff: (n) => setCutoffDay(n),
    viewDoc: (d) => setViewDoc(d),
    toggleDone: (stop) => void patchStop(trip, stop.id, { done: !stop.done }),
    tapStop: (stop, n) => tapStop(stop, n),
    longPress: (stop, n) => longPress(() => setActionsFor({ stop, day: n })),
    stopActions: (stop, n) => setActionsFor({ stop, day: n }),
    toggle: (n) => toggle(n),
    editDay: (n) => setDayEdit(n),
    map: (n) => onMap(n),
  };
  const acts = useMemo<DayActions>(
    () => ({
      reorder: (n) => actsNow.current!.reorder(n),
      addStop: (n) => actsNow.current!.addStop(n),
      pick: (p) => actsNow.current!.pick(p),
      cutoff: (n) => actsNow.current!.cutoff(n),
      viewDoc: (d) => actsNow.current!.viewDoc(d),
      toggleDone: (stop) => actsNow.current!.toggleDone(stop),
      tapStop: (stop, n) => actsNow.current!.tapStop(stop, n),
      longPress: (stop, n) => actsNow.current!.longPress(stop, n),
      stopActions: (stop, n) => actsNow.current!.stopActions(stop, n),
      toggle: (n) => actsNow.current!.toggle(n),
      editDay: (n) => actsNow.current!.editDay(n),
      map: (n) => actsNow.current!.map(n),
    }),
    [],
  );

  // No stops anywhere yet: one card that says how to fill the plan, instead of a column of empty days
  if (empty && !stays.length) {
    return (
      <>
        <PlanEmpty
          dates={`${total} ${total === 1 ? "day" : "days"} · ${fmtDateRange(trip.startDate, tripEndISO(trip))}`}
          placeName={place?.title}
          onPick={() => setPicking(true)}
          onImport={onImport}
          onAdd={() => setStopEdit({ stop: null, day: 1 })}
        />
        {picking && place && <PlacePicker trip={trip} place={place} onClose={() => setPicking(false)} />}
        {stopEdit && <StopSheet key={`new-${stopEdit.day}`} stop={null} day={stopEdit.day} onClose={() => setStopEdit(null)} />}
      </>
    );
  }

  return (
    <>
      {/* The week strip: one tile per day, today in gold with a Now line across it */}
      <div className="-mx-3.5 pb-3">
        <div ref={pills} className="flex items-stretch gap-1.5 overflow-x-auto no-scrollbar px-3.5 py-0.5" role="group" aria-label="Days">
          <button
            type="button"
            onClick={() => pickDay(null)}
            aria-pressed={only === null}
            className={cn("press shrink-0 w-12 min-h-16 rounded-2xl border t-label font-semibold flex items-center justify-center transition", only === null ? "bg-orbit-600 border-orbit-600 text-white" : "bg-card border-line text-ink")}
          >
            All
          </button>
          {trip.days.map((d, i) => {
            const n = i + 1;
            const date = dayDate(trip, n);
            const done = phase.phase === "done" || (today !== null && n < today);
            const isNow = n === today;
            const picked = only === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => pickDay(picked ? null : n)}
                aria-pressed={picked}
                className={cn(
                  "press relative shrink-0 w-12 min-h-16 rounded-2xl border flex flex-col items-center justify-center overflow-hidden transition",
                  picked ? "bg-orbit-600 border-orbit-600 text-white" : isNow ? "bg-gold-50 border-gold-400 text-ink" : "bg-card border-line text-ink",
                  done && !picked && "opacity-70",
                )}
              >
                <span className="sr-only">Day {n}, </span>
                <span className={cn("t-label font-semibold uppercase", picked ? "text-white/80" : isNow ? "text-gold-800" : "text-muted")} aria-hidden>
                  {isNow ? "Now" : date.toLocaleDateString("en", { weekday: "short" })}
                </span>
                <span className="t-title tabular-nums leading-none mt-0.5" aria-hidden>{date.getDate()}</span>
                <span className="sr-only">{fmtWeekdayDay(date)}{isNow ? ", today" : done ? ", done" : ""}</span>
                {done ? (
                  <Icon name="check" className={cn("w-3 h-3 mt-0.5", picked ? "text-white" : "text-muted")} strokeWidth={3} />
                ) : (
                  <span className={cn("w-1.5 h-1.5 rounded-full mt-1", d.stops.length ? (picked ? "bg-gold-400" : "bg-gold-400") : "bg-transparent")} aria-hidden />
                )}
                {isNow && (
                  // How far through today we are
                  <span className="absolute left-0 bottom-0 h-1 bg-gold-400 rounded-r-full" style={{ width: `${Math.round((nowMin / 1440) * 100)}%` }} aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {stays.length > 0 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 mb-3" role="group" aria-label="Places on this trip">
          {stays.map(({ d, range }) => (
            <button
              key={d.id}
              type="button"
              onClick={() => jumpTo(range.from)}
              className="shrink-0 min-h-9 px-3 rounded-full bg-card border border-line hover:border-orbit-400 t-label font-semibold text-ink inline-flex items-center gap-1.5 transition"
            >
              <Icon name="pin" className="w-3.5 h-3.5 text-orbit-600 shrink-0" strokeWidth={2.2} />
              {d.name}
              <span className="text-muted font-semibold">
                · {range.from === range.to ? fmtMonthDay(dayDate(trip, range.from)) : `${fmtMonthDay(dayDate(trip, range.from))} – ${fmtMonthDay(dayDate(trip, range.to))}`}
              </span>
            </button>
          ))}
        </div>
      )}

      <div ref={list} className="space-y-3">
        {shown.map((dayNum) => {
          const isToday = dayNum === today;
          const forced = isToday || only !== null;
          const st = stayOf(dayNum);
          return (
            <DayCard
              key={dayNum}
              dayNum={dayNum}
              day={trip.days[dayNum - 1]}
              sig={daySigs[dayNum - 1]}
              date={fmtWeekdayMonthDay(dayDate(trip, dayNum))}
              isToday={isToday}
              status={phase.phase === "done" || (today !== null && dayNum < today) ? "done" : isToday ? "live" : "upcoming"}
              open={forced !== expanded.includes(dayNum)}
              tile={tileOf(dayNum)}
              forced={forced}
              en={en}
              online={online}
              stay={st}
              stayKey={st ? `${st.d.id}:${st.d.name}:${st.range.from}-${st.range.to}:${st.d.coords?.lat ?? ""}` : ""}
              live={isToday ? { heroId, nowStopId: nowIdx >= 0 ? liveStops[nowIdx]?.id : undefined, nowMin } : null}
              shiftNote={isToday ? shiftNote(dayNum) : null}
              docsByStop={docsByStop}
              acts={acts}
            />
          );
        })}
      </div>

      {stopEdit && (
        <StopSheet
          key={stopEdit.stop ? stopEdit.stop.id : `new-${stopEdit.day}`}
          stop={stopEdit.stop}
          day={stopEdit.day}
          nearby={stopEdit.stop ? null : nearbyFor(stopEdit.day)}
          onPickNearby={(n, near) => {
            setStopEdit(null);
            setPickFor({ ...near, range: { from: n, to: n } });
          }}
          onClose={() => setStopEdit(null)}
        />
      )}
      {dayEdit !== null && <DaySheet day={dayEdit} onClose={() => setDayEdit(null)} />}
      {reorderDay !== null && <ReorderSheet key={reorderDay} day={reorderDay} onClose={() => setReorderDay(null)} />}
      {pickFor && (
        <PlacePicker
          key={`${pickFor.title}-${pickFor.range.from}`}
          trip={trip}
          place={{ title: pickFor.title, thumb: "", author: "", license: "", source: "", at: pickFor.at }}
          range={pickFor.range}
          onClose={() => setPickFor(null)}
        />
      )}
      {actionsFor && (
        <StopActions
          key={actionsFor.stop.id}
          stop={actionsFor.stop}
          day={actionsFor.day}
          onClose={() => setActionsFor(null)}
          onEdit={() => {
            const a = actionsFor;
            setActionsFor(null);
            setStopEdit(a);
          }}
        />
      )}
      {cutoffDay !== null && (
        <CutoffSheet day={cutoffDay} stops={cutoffStops} isToday={cutoffDay === today} liveLate={cutoffDay === today ? liveDelay(cutoffStops, nowMin) : 0} onClose={() => setCutoffDay(null)} />
      )}
      {viewDoc && (
        <DocViewer
          doc={viewDoc}
          onClose={() => setViewDoc(null)}
          onEdit={(d) => {
            setViewDoc(null);
            setEditDoc(d);
          }}
        />
      )}
      {editDoc && <DocSheet doc={editDoc} onClose={() => setEditDoc(null)} />}
    </>
  );
}

/** The plan before any stop: the agent's PDF or a WhatsApp plan is the quickest way in; a first stop by hand is the other. */
/** What a day card can ask the Plan to do. The object is stable, so cards that didn't change skip re-rendering. */
interface DayActions {
  reorder: (day: number) => void;
  addStop: (day: number) => void;
  pick: (p: { title: string; at: LatLng; range: { from: number; to: number } }) => void;
  cutoff: (day: number) => void;
  viewDoc: (d: TripDoc) => void;
  toggleDone: (stop: Stop) => void;
  tapStop: (stop: Stop, day: number) => void;
  longPress: (stop: Stop, day: number) => Record<string, (e: ReactPointerEvent) => void>;
  stopActions: (stop: Stop, day: number) => void;
  toggle: (day: number) => void;
  editDay: (day: number) => void;
  map: (day: number) => void;
}

type DayStatus = "done" | "live" | "upcoming";

/** One colour per state (as asked): the live day green, done days red, upcoming days a warm yellow. It colours the card's edge, the date tile and the status chip. */
const DAY_LOOK: Record<DayStatus, { edge: string; tile: string; chip: string; text: string }> = {
  upcoming: { edge: "bg-gold-400", tile: "bg-gold-50 text-gold-800", chip: "bg-gold-50 text-gold-800", text: "text-gold-800" },
  live: { edge: "bg-success", tile: "bg-success text-white", chip: "bg-success-tint text-success", text: "text-success" },
  done: { edge: "bg-danger", tile: "bg-danger-tint text-danger", chip: "bg-danger-tint text-danger", text: "text-danger" },
};

interface DayCardProps {
  dayNum: number;
  day: Day;
  /** The day's content as text: cards compare this rather than the object, which every sync replaces */
  sig: string;
  date: string;
  /** The date tile: weekday and day of the month */
  tile: { wd: string; dn: string };
  isToday: boolean;
  /** Where the day stands: it colours the card's edge and chip and words its status line */
  status: DayStatus;
  open: boolean;
  forced: boolean;
  en: boolean;
  online: boolean;
  stay?: { d: Destination; range: { from: number; to: number } };
  stayKey: string;
  /** Today only: the stop happening now or next, and the clock */
  live: { heroId?: string; nowStopId?: string; nowMin: number } | null;
  shiftNote: string | null;
  docsByStop: Map<string, TripDoc[]>;
  acts: DayActions;
}

const DayCard = memo(
  function DayCard({ dayNum, day, date, tile, isToday, status, open, forced, en, online, stay, live, shiftNote, docsByStop, acts }: DayCardProps) {
    const look = DAY_LOOK[status];
    const data = day;
    const stops = sortStops(data.stops);
    const route = dayRoute(stops);
    const exit = latestSafeExit(stops);
    const doneCount = stops.filter((s) => s.done).length;
    const hero = isToday ? stops.find((s) => s.id === live?.heroId) : undefined;
    // A folded day shows only its header; opening it shows every stop
    const visible = stops;
    const title = dayTitle(data, en);
    const offerPick = !!stay && online && dayNum === stay.range.from && !stops.length;
    // The status line: what state the day is in (coloured), then the detail in grey
    const count = `${stops.length} stop${stops.length === 1 ? "" : "s"}`;
    const state = status === "live" ? "Live now" : status === "done" ? "Day done" : stops.length ? `Starts ${fmtTime(stops[0].time)}` : "Nothing planned yet";
    const detail = !stops.length
      ? status === "upcoming"
        ? ""
        : "Nothing planned"
      : status === "live"
        ? doneCount === stops.length
          ? `All ${stops.length} done`
          : `${doneCount} of ${stops.length} done${hero ? ` · next ${fmtTime(hero.time)}` : ""}`
        : count;
    return (
      <section data-day={dayNum} aria-labelledby={`day-h-${dayNum}`} className="relative bg-card rounded-[22px] scroll-mt-16 border border-line shadow-lift overflow-hidden">
        <span aria-hidden className={cn("absolute left-0 top-3.5 bottom-3.5 w-1 rounded-r", look.edge)} />
        <div className="pl-4 pr-2 py-3 flex items-start gap-3">
          <span aria-hidden className={cn("w-12 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 tabular-nums", look.tile)}>
            <span className="t-label font-semibold uppercase leading-none opacity-85">{tile.wd}</span>
            <span className="t-headline leading-none mt-1">{tile.dn}</span>
          </span>
          <button type="button" onClick={() => acts.toggle(dayNum)} aria-expanded={open} aria-controls={`day-b-${dayNum}`} className="flex-1 min-w-0 min-h-14 text-left">
            <h2 id={`day-h-${dayNum}`} className="flex items-center gap-2 flex-wrap">
              <span className="sr-only">
                Day {dayNum}, {date}
                {isToday ? ", today" : status === "done" ? ", done" : ""}
                {title && !DEFAULT_TITLE.test(title) ? `: ${title}` : ""}
              </span>
              <span aria-hidden className={cn("inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full t-label font-semibold", look.chip)}>
                {status === "live" && <span className="chip-pulse w-1.5 h-1.5 rounded-full bg-current" />}
                {status === "done" && <Icon name="check" className="w-3 h-3" strokeWidth={3} />}
                {state}
              </span>
              <span aria-hidden className="t-label font-semibold text-muted">Day {dayNum}</span>
            </h2>
            {stay && (
              <p className="mt-1 t-label font-semibold text-orbit-700 flex items-center gap-1 min-w-0">
                <Icon name="pin" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                <span className="truncate">{stay.d.name}</span>
              </p>
            )}
            <p aria-hidden className={cn("t-title mt-1", status === "done" ? "text-muted" : "text-ink")}>{title && !DEFAULT_TITLE.test(title) ? title : date}</p>
            <p className="t-label text-muted mt-0.5 truncate">
              {[detail, route.known ? `${route.estimated ? "≈ " : ""}${fmtKm(route.km)}` : ""].filter(Boolean).join(" · ") || (status === "upcoming" ? "Tap to add stops" : "")}
            </p>
            {shiftNote && (
              <p className="t-label font-semibold text-gold-800 mt-1 flex items-center gap-1">
                <Icon name="timer" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                {shiftNote}
              </p>
            )}
          </button>
          <span aria-hidden className={cn("w-9 h-11 flex items-center justify-center text-muted shrink-0 transition-transform duration-300 [transition-timing-function:var(--ease-spring)]", open && "rotate-180")}>
            <Icon name="chevronDown" className="w-5 h-5" strokeWidth={2.4} />
          </span>
        </div>

        <div id={`day-b-${dayNum}`} className="fold" data-open={open} inert={!open}>
          <div className="fold-in">
          <div>
        {offerPick && stay && <PickNear name={stay.d.name} at={stay.d.coords ?? null} online={online} onPick={(at) => acts.pick({ title: stay.d.name, at, range: stay.range })} />}

        {stops.length > 0 && (
          <div className="px-4 pb-4">
            {isToday && doneCount < stops.length ? (
              // Every trip day: one tap to shift the rest of today when the group is late
              <button
                type="button"
                onClick={() => acts.cutoff(dayNum)}
                className="w-full min-h-11 mb-3 py-2 px-3 rounded-xl bg-gold-50 border border-gold-200 flex items-center justify-between gap-2 text-left"
              >
                <span className="min-w-0 flex items-start gap-1.5">
                  <Icon name="timer" className="w-4 h-4 shrink-0 mt-0.5 text-gold-800" strokeWidth={2} />
                  <span className="min-w-0">
                    <span className="block t-label font-semibold text-gold-800 whitespace-nowrap">Running late?</span>
                    {exit && <span className="block t-label font-semibold text-gold-800/85">Leave by {fmtMinutes(exit.minutes)}</span>}
                  </span>
                </span>
                <span className="t-label font-semibold text-orbit-700 whitespace-nowrap shrink-0">Shift the day ›</span>
              </button>
            ) : (
              exit && (
                <button
                  type="button"
                  onClick={() => acts.cutoff(dayNum)}
                  className="w-full min-h-11 mb-3 py-2 px-3 rounded-xl bg-gold-50 border border-gold-200 flex items-center justify-between gap-2 text-left"
                >
                  <span className="t-label font-semibold text-gold-800 flex items-center gap-1.5">
                    <Icon name="timer" className="w-4 h-4 shrink-0" strokeWidth={2} />
                    Latest safe exit {fmtMinutes(exit.minutes)}
                  </span>
                  <span className="t-label font-semibold text-orbit-700">Running late?</span>
                </button>
              )
            )}

            {visible.map((stop, idx) => {
              const leg = route.legs[idx];
              const next = visible[idx + 1];
              const linked = docsByStop.get(stop.id) ?? [];
              const isHero = hero?.id === stop.id;
              const isLive = isHero && isToday && live?.nowStopId === stop.id;
              const place = stopPlace(stop, en);
              // The live card stays short: two rule chips at most; the rest are in the stop
              const allChips = stopChips(stop);
              const shownChips = isHero ? allChips.slice(0, 2) : allChips;
              const chips = (
                <>
                  <Chips chips={shownChips} className="mt-2" />
                  {allChips.length > shownChips.length && <span className="block mt-1 t-label font-semibold text-muted">+{allChips.length - shownChips.length} more in the stop</span>}
                  {linked.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {linked.map((d) => (
                        <button key={d.id} type="button" onClick={() => acts.viewDoc(d)} className="min-h-11 px-3 rounded-xl bg-orbit-50 text-orbit-700 t-label font-semibold max-w-full inline-flex items-center gap-1">
                          <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate min-w-0">{d.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              );
              return (
                <div key={stop.id}>
                  <div className="flex items-stretch">
                    <span className={cn("w-[64px] shrink-0 pt-[3px] t-label font-semibold whitespace-nowrap", isHero ? "text-ink" : "text-orbit-600")}>{fmtTime(stop.time)}</span>
                    <span className="w-6 shrink-0 flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => acts.toggleDone(stop)}
                        aria-label={stop.done ? `Mark ${place} not done` : `Mark ${place} done`}
                        aria-pressed={!!stop.done}
                        className="w-12 h-12 -m-3 shrink-0 flex items-center justify-center"
                      >
                        <span
                          className={cn(
                            "w-6 h-6 rounded-full flex items-center justify-center transition",
                            stop.done ? "bg-orbit-600 text-white animate-pop" : isHero ? "bg-gold-400 border-[3px] border-card ring-2 ring-gold-400" : "bg-card border-2 border-orbit-400",
                          )}
                        >
                          {stop.done && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} />}
                        </span>
                      </button>
                      {next && <span className="flex-1 w-0.5 bg-line mt-1" />}
                    </span>
                    <div className="flex-1 min-w-0 pl-4 pb-1">
                      {isHero ? (
                        <div className="-mt-1 rounded-xl bg-gold-50 border border-gold-200 p-4 space-y-3">
                          <div>
                            <span className="inline-flex items-center h-[22px] px-2 rounded-md bg-gold-400 text-ongold t-label font-semibold">
                              {isLive ? "Happening now" : `Next · ${fmtCountdown(live?.nowMin ?? 0, minutesOf(stop.time))}`}
                            </span>
                            <button type="button" onClick={() => acts.tapStop(stop, dayNum)} {...acts.longPress(stop, dayNum)} className="block w-full min-h-11 text-left mt-2 select-none">
                              <span className="block t-title text-ink">{place}</span>
                              {(stop.note || stop.closesAt) && (
                                <span className="block t-label text-muted mt-0.5">
                                  {[stopNote(stop, en), stop.closesAt ? `Closes ${fmtTime(stop.closesAt)}` : ""].filter(Boolean).join(" · ")}
                                </span>
                              )}
                            </button>
                            {chips}
                          </div>
                          <a href={mapsPlaceUrl(stop)} target="_blank" rel="noopener noreferrer" className="w-full min-h-12 rounded-xl bg-gold-400 text-ongold t-body font-semibold flex items-center justify-center gap-2">
                            <Icon name="navigate" className="w-[18px] h-[18px]" strokeWidth={2.4} />
                            Navigate
                          </a>
                        </div>
                      ) : (
                        <div className="flex items-start gap-2">
                          <div className="flex-1 min-w-0">
                            <button type="button" onClick={() => acts.tapStop(stop, dayNum)} {...acts.longPress(stop, dayNum)} className="flex w-full min-h-11 flex-col items-stretch justify-start text-left pt-0.5 select-none">
                              <span className={cn("block t-body font-semibold", stop.done ? "text-muted" : "text-ink")}>{place}</span>
                              {stop.note && <span className="block t-label text-muted mt-0.5">{stopNote(stop, en)}</span>}
                            </button>
                            {chips}
                          </div>
                          <button
                            type="button"
                            onClick={() => acts.stopActions(stop, dayNum)}
                            aria-label={`Actions for ${place}`}
                            className="w-11 h-11 -mt-2 -mr-2 rounded-full text-muted hover:text-ink hover:bg-well flex items-center justify-center shrink-0 transition"
                          >
                            <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  {isToday && live && next && minutesOf(stop.time) <= live.nowMin && live.nowMin < minutesOf(next.time) && (
                    <div className="flex items-center gap-2 my-1" aria-label={`Now, ${fmtMinutes(live.nowMin)}`}>
                      <span className="w-[64px] shrink-0 t-label font-semibold text-gold-800 tabular-nums">{fmtMinutes(live.nowMin)}</span>
                      <span className="w-2.5 h-2.5 rounded-full bg-gold-400 chip-pulse shrink-0" />
                      <span className="flex-1 h-0.5 rounded-full bg-gold-400" />
                      <span className="t-label font-semibold text-gold-800">Now</span>
                    </div>
                  )}
                  {next && (
                    <div className={cn("flex items-stretch", leg && leg.km < 1 && "h-3")}>
                      <span className="w-[64px] shrink-0" />
                      <span className="w-6 shrink-0 flex justify-center">
                        <span className="w-0.5 bg-line" />
                      </span>
                      {/* Next stop at the same place (temple parking → darshan): no "0 km · 1m" row */}
                      {!(leg && leg.km < 1) && (
                        <span className="pl-4 min-h-11 flex flex-col justify-center gap-1">
                          <a href={mapsDirectionsUrl(stop, next)} target="_blank" rel="noopener noreferrer" className="self-start min-h-7 px-2 rounded-md bg-orbit-50 text-orbit-600 t-label font-semibold inline-flex items-center gap-1">
                            <Icon name="navigate" className="w-3 h-3" strokeWidth={2.4} />
                            {leg ? `${leg.estimated ? "≈ " : ""}${fmtKm(leg.km)}` : "Directions"}
                          </a>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="mt-2 pt-1 border-t border-line flex items-center justify-between gap-2 min-h-[52px]">
              {stops.length > 1 ? (
                <button type="button" onClick={() => acts.reorder(dayNum)} className="min-h-11 t-label font-semibold text-orbit-700 flex items-center gap-1.5">
                  <Icon name="reorder" className="w-4 h-4" strokeWidth={2.2} />
                  Reorder
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => acts.addStop(dayNum)}
                aria-label={`Add a stop to Day ${dayNum}`}
                className="press min-h-10 px-3.5 rounded-xl bg-orbit-50 text-orbit-700 t-label font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
                Add stop
              </button>
            </div>

            <div className="pt-1 border-t border-line flex items-center gap-2">
              <button type="button" onClick={() => acts.editDay(dayNum)} className="flex-1 min-w-0 min-h-11 text-left t-label text-muted flex items-center gap-2">
                <Icon name="bed" className="w-4 h-4 shrink-0" strokeWidth={1.9} />
                <span className="truncate">
                  Night stay: <span className="font-semibold text-ink">{dayStay(data, en) || "Not set"}</span>
                </span>
              </button>
              {route.known && <span className="t-label text-muted shrink-0">{route.estimated ? "≈ " : ""}{fmtKm(route.km)}</span>}
              <button type="button" onClick={() => acts.map(dayNum)} className="min-h-11 px-4 rounded-full border border-line bg-card text-ink t-label font-semibold flex items-center gap-2 shrink-0">
                <Icon name="map" className="w-4 h-4" strokeWidth={2} />
                Map
              </button>
            </div>
          </div>
        )}

        {stops.length === 0 && (
          <div className="px-4 pb-4 flex items-center justify-between gap-2">
            <span className="t-label text-muted">No stops yet</span>
            <button
              type="button"
              onClick={() => acts.addStop(dayNum)}
              aria-label={`Add a stop to Day ${dayNum}`}
              className="press min-h-10 px-3.5 rounded-xl bg-orbit-50 text-orbit-700 t-label font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
              Add stop
            </button>
          </div>
        )}
          </div>
          </div>
        </div>
      </section>
    );
  },
  (a, b) =>
    a.sig === b.sig &&
    a.date === b.date &&
    a.tile.wd === b.tile.wd &&
    a.tile.dn === b.tile.dn &&
    a.isToday === b.isToday &&
    a.status === b.status &&
    a.open === b.open &&
    a.forced === b.forced &&
    a.en === b.en &&
    a.online === b.online &&
    a.stayKey === b.stayKey &&
    a.shiftNote === b.shiftNote &&
    a.docsByStop === b.docsByStop &&
    a.acts === b.acts &&
    a.live?.heroId === b.live?.heroId &&
    a.live?.nowStopId === b.live?.nowStopId &&
    a.live?.nowMin === b.live?.nowMin,
);

/**
 * "Pick places near …" on a place's first empty day. A place added offline has no pin yet:
 * it's looked up by name here, and the button shows once it's found.
 */
function PickNear({ name, at, online, onPick }: { name: string; at: LatLng | null; online: boolean; onPick: (at: LatLng) => void }) {
  const found = useTripPlace(name, online && !at);
  const where = at ?? found?.at ?? null;
  if (!where) return null;
  return (
    <div className="px-4 pb-4">
      <button
        type="button"
        onClick={() => onPick(where)}
        className="w-full min-h-11 rounded-xl border border-dashed border-orbit-300 bg-orbit-50/60 hover:bg-orbit-50 t-label font-semibold text-orbit-700 flex items-center justify-center gap-1.5 transition"
      >
        <Icon name="sparkles" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
        Pick places near {name}
      </button>
    </div>
  );
}

function PlanEmpty({ dates, placeName, onPick, onImport, onAdd }: { dates: string; placeName?: string; onPick: () => void; onImport: () => void; onAdd: () => void }) {
  return (
    <div className="bg-card rounded-[26px] border border-line shadow-xs px-5 pt-5 pb-5 text-center">
      <PlanArt />
      <span className="mt-2 inline-flex px-3 py-1 rounded-full bg-gold-50 text-gold-800 t-label font-semibold">{dates}</span>
      <h2 className="mt-3 t-headline text-ink">Map out your journey</h2>
      <p className="t-body text-muted mt-1.5 mx-auto max-w-[290px]">
        {placeName ? `Pick places to see in ${placeName}, import your travel agent's PDF or WhatsApp plan, or add your first stop yourself.` : "Import your travel agent's PDF or WhatsApp plan, or add your first stop yourself."}
      </p>
      <div className="mt-5 flex flex-col gap-2.5">
        {placeName && (
          <button type="button" onClick={onPick} className={buttonCls({ variant: "primary", size: "lg" })}>
            <Icon name="pin" className="w-4 h-4" />
            Pick places in {placeName}
          </button>
        )}
        <button
          type="button"
          onClick={onImport}
          className={cn(
            "min-h-12 px-4 rounded-full active:scale-[0.98] t-body transition inline-flex items-center justify-center gap-2",
            placeName ? "bg-warmbg border border-line hover:border-orbit-400 text-ink font-semibold" : "bg-orbit-600 hover:bg-primary-hover text-white font-semibold shadow-sm shadow-orbit-600/20",
          )}
        >
          <Icon name="file" className="w-4 h-4" />
          Import a PDF or WhatsApp plan
        </button>
        <button type="button" onClick={onAdd} className="min-h-12 px-4 rounded-full bg-warmbg border border-line hover:border-orbit-400 text-ink t-body font-semibold transition inline-flex items-center justify-center gap-1.5">
          <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
          Add a Day 1 stop
        </button>
      </div>
    </div>
  );
}

// ---------------- running late ----------------

const LEVEL_STYLE: Record<Level, string> = {
  green: "bg-success-tint border-success-line text-ink",
  amber: "bg-gold-50 border-gold-200 text-gold-800",
  red: "bg-danger-tint border-danger-line text-ink",
};

/**
 * Running late? Pick how late the group is; Orbit checks every closing time and suggests
 * fixes (Gemini when it's available, its own rules otherwise). On the day itself one tap
 * shifts the rest of the day for everyone, with Undo. Other days get a read-only preview.
 */
function CutoffSheet({ day, stops, liveLate, isToday, onClose }: { day: number; stops: Stop[]; liveLate: number; isToday: boolean; onClose: () => void }) {
  const { trip, user, docs, photos, expenses, bookings } = useTripData();
  const [en] = usePlanEnglish(trip);
  const options = [
    ...(liveLate > 0 ? [{ key: liveLate, label: `Now +${fmtDuration(liveLate)}` }] : []),
    { key: 30, label: "+30m" },
    { key: 60, label: "+60m" },
    { key: 90, label: "+90m" },
  ];
  const [delay, setDelay] = useState(options[0].key);
  const [applied, setApplied] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const nextDay = day < trip.days.length ? day + 1 : null;
  const stay = trip.days[day - 1] ? dayStay(trip.days[day - 1], en) : "";

  // Orbit's own suggestions, then Gemini's when they arrive for this delay
  const rules = useMemo(() => ruleSuggestions(stops, delay, nextDay), [stops, delay, nextDay]);
  const [ai, setAi] = useState<{ delay: number; list: LateSuggestion[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const needsHelp = rules.length > 0;
  // AI suggestions are a Pro feature; a free trip shows Orbit's own (lib/plans.ts)
  const aiAllowed = tripHasPro(trip);
  useEffect(() => {
    if (!isToday || !needsHelp || !aiAllowed) return;
    let alive = true;
    setAsking(true);
    const t = setTimeout(() => {
      const next = nextDay ? sortStops(trip.days[nextDay - 1]?.stops ?? [])[0] : undefined;
      void aiLateAdvice({
        tripId: trip.id,
        day,
        delay,
        stops: stops.map((s) => ({ id: s.id, time: s.time, place: stopPlace(s, true), closesAt: s.closesAt ?? null, done: !!s.done })),
        nextDay,
        nextDayStart: next?.time ?? null,
        stay,
      }).then((list) => {
        if (!alive) return;
        setAsking(false);
        if (list && list.length) setAi({ delay, list });
      });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
      setAsking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delay, isToday, needsHelp]);
  const fromAi = ai && ai.delay === delay ? ai.list : null;
  const suggestions = fromAi ?? rules;
  const fixes: LateFix[] = suggestions.filter((x) => applied.includes(x.id));
  const plan = shiftPlan(stops, delay, fixes, nextDay);
  const out = plan.outcome;

  function toggle(id: string) {
    setApplied((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  }

  /** Writes the shifted times, skips and moves; Undo puts every stop back where it was. */
  async function shiftDay() {
    setBusy(true);
    const before = Object.fromEntries(plan.kept.map((k) => [k.stop.id, k.stop.time]));
    const after = Object.fromEntries(plan.kept.map((k) => [k.stop.id, hhmm(k.eta)]));
    const skipped = plan.skipped.map((st) => ({ stop: st, links: linksOf(st.id, { docs, photos, expenses, bookings }) }));
    const moved = plan.moved;
    try {
      const fresh = await currentTrip(trip.id);
      if (!fresh) return;
      const shift = { by: user.id, day, minutes: delay, stops: plan.kept.length + moved.length + skipped.length, at: Date.now() };
      await repo().updateTrip(trip.id, { days: withTimes(fresh.days, day, after), lastShift: shift });
      notifyTrip(trip.id, "shift");
      for (const m of moved) await moveStopToDay(trip.id, m.stop.id, m.toDay, docs);
      for (const sk of skipped) {
        const now = await currentTrip(trip.id);
        if (now) await deleteStop(now, sk.stop.id, { docs, photos, expenses, bookings });
      }
      onClose();
      const n = plan.kept.length;
      toast(`Moved ${n} ${n === 1 ? "stop" : "stops"} by ${fmtDuration(delay)}`, {
        label: "Undo",
        run: async () => {
          const now = await currentTrip(trip.id);
          if (now) await repo().updateTrip(trip.id, { days: withTimes(now.days, day, before), lastShift: now.lastShift?.at === shift.at ? null : now.lastShift ?? null });
          for (const m of moved) await moveStopToDay(trip.id, m.stop.id, day, docs);
          for (const sk of skipped) await restoreStop(trip.id, day, sk.stop, sk.links);
        },
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block t-label font-semibold text-gold-800">{isToday ? "Today" : "Preview"} · Day {day}</span>
          <span className="block">Running late?</span>
        </span>
      }
      footer={
        isToday ? (
          <div className="space-y-1.5">
            <button type="button" onClick={() => void shiftDay()} disabled={busy || plan.kept.length + plan.skipped.length + plan.moved.length === 0} className={primaryBtn}>
              {busy ? "Saving…" : `Shift the rest of today by ${fmtDuration(delay)}`}
            </button>
            <p className="t-label text-muted text-center">Everyone in the trip sees the new times. You can undo.</p>
          </div>
        ) : undefined
      }
    >
      <p className="t-label text-muted -mt-2">
        {isToday ? "How late is the group? Orbit checks every closing time before anything moves." : "A preview: on the day itself you can shift the plan in one tap."}
      </p>
      <div className={cn("grid gap-2", options.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            onClick={() => setDelay(o.key)}
            aria-pressed={delay === o.key}
            className={cn("min-h-11 rounded-xl t-label font-semibold border transition", delay === o.key ? "bg-ink text-warmbg border-ink shadow-xs" : "bg-well text-ink border-line")}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className={cn("rounded-2xl p-4 border space-y-2", LEVEL_STYLE[out.level])}>
        <h4 className="t-body font-semibold">{out.title}</h4>
        <p className="t-label opacity-90">{out.detail}</p>
        {(out.checks.length > 0 || out.last) && (
          <ul className="pt-2 border-t border-current/15 space-y-1">
            {out.checks.map((c) => (
              <li key={c.stop.id} className="flex items-center justify-between gap-2 t-label">
                <span className="font-semibold truncate">{stopPlace(c.stop, en)}</span>
                <span className="font-semibold shrink-0 tabular-nums">
                  ~{fmtMinutes(c.eta)} / closes {fmtMinutes(c.closes)} · {c.buffer < 0 ? "missed" : c.buffer < 30 ? "tight" : "OK"}
                </span>
              </li>
            ))}
            {out.last && (
              <li className="t-label font-semibold flex items-center gap-1.5">
                <Icon name="bed" className="w-4 h-4" strokeWidth={1.9} />
                {stay ? `Reach ${stay}` : `Last stop`} ~{fmtMinutes(minutesOf(out.last.stop.time))}
              </li>
            )}
          </ul>
        )}
      </div>
      {(suggestions.length > 0 || asking) && (
        <div className="space-y-2">
          <p className="t-label font-semibold text-muted flex items-center gap-1.5">
            <Icon name="sparkles" className="w-3.5 h-3.5 text-orbit-600" strokeWidth={2} />
            {fromAi ? "Suggested by Orbit AI" : asking ? "Asking Orbit AI…" : "Suggested by Orbit"}
          </p>
          {!aiAllowed && isToday && (
            <button type="button" onClick={() => openUnlock(trip.id, "late_ai")} className="t-caption font-semibold text-orbit-700 text-left">
              Smarter AI suggestions come with a Trip Pass or Orbit Pro
            </button>
          )}
          {suggestions.map((x) => {
            const on = applied.includes(x.id);
            return (
              <div key={x.id} className="rounded-2xl border border-line p-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="t-label text-ink">{x.title}</p>
                  {x.why && <p className="t-label text-muted mt-0.5">{x.why}</p>}
                </div>
                {isToday && (
                  <button
                    type="button"
                    onClick={() => toggle(x.id)}
                    aria-pressed={on}
                    className={cn("min-h-10 min-w-[72px] px-3 rounded-xl t-label font-semibold shrink-0", on ? "bg-card border border-control text-ink" : "bg-orbit-600 text-white")}
                  >
                    {on ? "Undo" : "Apply"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {stops.every((st) => !st.closesAt) && <p className="t-label text-muted">Tip: add a “Closes at” time to stops with a closing time, timed entry or last boat to get real cutoff warnings.</p>}
    </Sheet>
  );
}

// ---------------- stop quick actions ----------------

/** ⋯ or long-press on a stop: the everyday changes without opening the full editor. Every change can be undone. */
function StopActions({ stop, day, onClose, onEdit }: { stop: Stop; day: number; onClose: () => void; onEdit: () => void }) {
  const { trip, docs, photos, expenses, bookings } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [, setUI] = useTripUI(trip.id);
  const [moving, setMoving] = useState(false);
  const name = stopPlace(stop, en);

  async function later(by: number) {
    const before = stop.time;
    const t = nudgeTime(stop.time, by);
    onClose();
    await patchStop(trip, stop.id, { time: t });
    toast(`${name} now at ${fmtTime(t)}`, { label: "Undo", run: () => void patchStopNow(trip.id, stop.id, { time: before }) });
  }

  async function moveTo(n: number) {
    onClose();
    await moveStopToDay(trip.id, stop.id, n, docs);
    toast(`Moved ${name} to Day ${n}`, { label: "Undo", run: () => void moveStopToDay(trip.id, stop.id, day, docs) });
  }

  async function remove() {
    const links = linksOf(stop.id, { docs, photos, expenses, bookings });
    onClose();
    await deleteStop(trip, stop.id, { docs, photos, expenses, bookings });
    toast(`Deleted ${name}`, { label: "Undo", run: () => void restoreStop(trip.id, day, stop, links) });
  }

  function addExpense() {
    onClose();
    setUI({ addExpenseAt: stop.id });
    switchTab(trip.id, "expenses");
  }

  const row = "w-full min-h-14 px-3.5 flex items-center gap-3 text-left hover:bg-well transition t-body font-semibold text-ink";
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block truncate">{moving ? `Move ${name}` : name}</span>
          <span className="block t-label font-semibold text-muted mt-0.5">
            Day {day} · {fmtTime(stop.time)}
          </span>
        </span>
      }
    >
      {moving ? (
        <div className="space-y-2 pb-1">
          {trip.days.map((d, i) =>
            i + 1 === day ? null : (
              <button key={i} type="button" onClick={() => void moveTo(i + 1)} className="w-full min-h-14 px-3.5 rounded-2xl border border-line bg-card hover:border-orbit-400 flex items-center gap-3 text-left transition">
                <DayBadgeLabel day={i + 1} />
                <span className="min-w-0">
                  <span className="block t-label text-ink">{fmtWeekdayMonthDay(dayDate(trip, i + 1))}</span>
                  {dayTitle(d, en) && !DEFAULT_TITLE.test(dayTitle(d, en)) && <span className="block t-label text-muted truncate">{dayTitle(d, en)}</span>}
                </span>
              </button>
            ),
          )}
          <p className="t-label text-muted">It keeps its time and its tickets.</p>
        </div>
      ) : (
        <div className="space-y-3 pb-1">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void later(15)} className="min-h-12 rounded-2xl border border-control bg-card t-body font-semibold text-ink">
              +15 min
            </button>
            <button type="button" onClick={() => void later(30)} className="min-h-12 rounded-2xl border border-control bg-card t-body font-semibold text-ink">
              +30 min
            </button>
          </div>
          <div className="bg-warmbg rounded-2xl border border-line divide-y divide-line overflow-hidden">
            {trip.days.length > 1 && (
              <button type="button" onClick={() => setMoving(true)} className={row}>
                <Icon name="calendar" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
                <span className="flex-1">Move to another day</span>
                <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
              </button>
            )}
            <button type="button" onClick={addExpense} className={row}>
              <Icon name="card" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
              <span className="flex-1">Add expense here</span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
            </button>
            <a href={mapsPlaceUrl(stop)} target="_blank" rel="noopener noreferrer" onClick={onClose} className={row}>
              <Icon name="navigate" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
              <span className="flex-1">Navigate</span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
            </a>
            <button type="button" onClick={onEdit} className={row}>
              <Icon name="pencil" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
              <span className="flex-1">Edit all details</span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
            </button>
          </div>
          <button type="button" onClick={() => void remove()} className="w-full min-h-12 rounded-2xl bg-danger-tint border border-danger-line text-danger t-body font-semibold">
            Delete stop
          </button>
          <p className="t-label text-muted text-center">Tip: long-press a stop to open this.</p>
        </div>
      )}
    </Sheet>
  );
}

function DayBadgeLabel({ day }: { day: number }) {
  return <span className="shrink-0 px-2 py-0.5 rounded-md bg-orbit-600 text-white t-label font-semibold">DAY {day}</span>;
}

// ---------------- stop editor ----------------

function chipsToText(chips: StopChip[] | undefined) {
  return (chips ?? []).map((c) => c.text).join(", ");
}

function textToChips(text: string): StopChip[] {
  return text
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((t) => ({ text: t.slice(0, 32), tone: chipToneFor(t) }));
}

// Half-width time fields: no clock icon (tapping the field opens the picker), so "10:00 AM" fits at large text sizes too.
const timeCls = "px-2.5 [&::-webkit-calendar-picker-indicator]:hidden";

function StopSheet({
  stop,
  day,
  nearby = null,
  onPickNearby,
  onClose,
}: {
  stop: Stop | null;
  day: number;
  /** A new stop: well-known places around this day to pick from instead */
  nearby?: { title: string; at: LatLng } | null;
  onPickNearby?: (day: number, near: { title: string; at: LatLng }) => void;
  onClose: () => void;
}) {
  const { trip, docs, photos, expenses, bookings } = useTripData();
  const online = useOnline();
  const [toDay, setToDay] = useState(day);
  const [place, setPlace] = useState(stop?.place ?? "");
  const [note, setNote] = useState(stop?.note ?? "");
  const [tags, setTags] = useState(chipsToText(stop?.chips));
  const [closesAt, setClosesAt] = useState(stop?.closesAt ?? "");
  const [coords, setCoords] = useState<LatLng | null>(stop?.coords ?? null);
  // A new stop's time follows the day's last stop (and the drive there) until the person sets it
  const phaseNow = tripPhase(trip, new Date());
  const nowOnDay = phaseNow.phase === "live" && phaseNow.day === toDay ? new Date().getHours() * 60 + new Date().getMinutes() : null;
  const suggested = suggestTime(trip.days[toDay - 1]?.stops ?? [], coords, nowOnDay);
  const [typedTime, setTypedTime] = useState<string | null>(stop?.time ?? null);
  const time = typedTime ?? suggested.time;
  const setTime = (t: string) => setTypedTime(t);
  // Places that match the name, while it's being typed (Photon, debounced); picking one sets the name and the pin
  const [nameHits, setNameHits] = useState<PlaceHit[]>([]);
  const [pickedName, setPickedName] = useState<string | null>(stop?.coords ? stop.place : null);
  useEffect(() => {
    const q = place.trim();
    if (!online || q.length < 3 || q === pickedName || parseLatLng(q)) {
      setNameHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(q, nearestKnownCoords(trip.days, toDay - 1), ctrl.signal)
        .then((res) => !ctrl.signal.aborted && setNameHits(res.slice(0, 4)))
        .catch(() => !ctrl.signal.aborted && setNameHits([]));
    }, 400);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, online, pickedName]);
  const sortedDay = sortStops(trip.days[day - 1].stops);
  const nextStop = stop ? sortedDay[sortedDay.findIndex((s) => s.id === stop.id) + 1] : undefined;
  const typedLeg = stop?.legOverride && nextStop && (!stop.legOverride.toStopId || stop.legOverride.toStopId === nextStop.id) ? stop.legOverride : null;
  const [legKm, setLegKm] = useState(typedLeg ? String(typedLeg.km) : "");
  const [legH, setLegH] = useState(typedLeg ? String(Math.floor(typedLeg.minutes / 60)) : "");
  const [legM, setLegM] = useState(typedLeg ? String(typedLeg.minutes % 60) : "");
  const [attach, setAttach] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const linked = stop ? docs.filter((d) => d.stopId === stop.id) : [];
  const attachable = docs.filter((d) => d.stopId !== stop?.id);
  const isLast = stop ? sortedDay.at(-1)?.id === stop.id : true;
  // A new stop needs a name and a time; the rest opens on demand (or when the stop already uses it).
  const [more, setMore] = useState(() => !!stop && !!(stop.note || stop.chips?.length || typedLeg || linked.length));
  const dayChips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dayChips.current?.querySelector("[data-on]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);

  async function find() {
    const q = (query || place).trim();
    if (!q) return;
    setSearching(true);
    setSearchErr(null);
    try {
      const res = await searchPlaces(q, nearestKnownCoords(trip.days, day - 1));
      setHits(res);
      if (!res.length) setSearchErr("No matches — try a nearby town, or paste coordinates like 16.07, 78.86");
    } catch {
      setHits(null);
      setSearchErr(online ? "Place search isn't reachable right now — paste coordinates (lat, lng) instead" : "You're offline — paste coordinates (lat, lng) from Google Maps instead");
    } finally {
      setSearching(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const km = Number(legKm);
    const minutes = (Number(legH) || 0) * 60 + (Number(legM) || 0);
    const id = stop?.id ?? newId();
    const order = sortStops([...trip.days[toDay - 1].stops.filter((s) => s.id !== id), { id, time, place: "", note: "" }]);
    const following = order[order.findIndex((s) => s.id === id) + 1];
    const next: Stop = {
      id,
      time,
      place: place.trim(),
      note: note.trim(),
      ...keptEnglish(stop, place.trim(), note.trim()),
      chips: textToChips(tags),
      closesAt: closesAt || null,
      done: stop?.done ?? false,
      coords,
      legOverride: legKm && km >= 0 && minutes > 0 && following ? { km: Math.round(km), minutes, toStopId: following.id } : null,
    };
    // Keep the leg only if the stop stays on its day: on a new day the next stop is a different one
    if (stop && toDay !== day) next.legOverride = null;
    await saveStop(trip, toDay, next);
    if (stop && toDay !== day) for (const d of docs) if (d.stopId === stop.id) await repo().update(trip.id, "docs", d.id, { day: toDay });
    if (attach) {
      const d = docs.find((x) => x.id === attach);
      if (d) await repo().update(trip.id, "docs", d.id, { stopId: next.id, day: toDay });
    }
    toast(stop ? (toDay !== day ? `Moved to Day ${toDay}` : "Stop updated") : `Added “${next.place}” to Day ${toDay}`);
    onClose();
  }

  async function remove() {
    if (!stop) return;
    const links = linksOf(stop.id, { docs, photos, expenses, bookings });
    onClose();
    await deleteStop(trip, stop.id, { docs, photos, expenses, bookings });
    toast(`Deleted ${stop.place}`, { label: "Undo", run: () => void restoreStop(trip.id, day, stop, links) });
  }

  return (
    <Sheet open onClose={onClose} title={stop ? "Edit stop" : `Add a stop to Day ${toDay}`}>
      {!stop && onPickNearby && (nearby || !online) && (
        <button
          type="button"
          aria-disabled={!online || !nearby || undefined}
          onClick={() => online && nearby && onPickNearby(toDay, nearby)}
          className="w-full min-h-12 px-3.5 rounded-2xl border border-dashed border-orbit-300 bg-orbit-50/60 hover:bg-orbit-50 flex items-center gap-2.5 text-left transition aria-disabled:bg-well aria-disabled:border-line aria-disabled:cursor-default"
        >
          <Icon name="sparkles" className="w-4 h-4 text-orbit-700 shrink-0" strokeWidth={2.2} />
          <span className="min-w-0 flex-1">
            <span className="block t-label font-semibold text-orbit-700">{nearby ? `Pick places near ${nearby.title}` : "Pick places nearby"}</span>
            <span className="block t-label text-muted">{online ? "Well-known places with photos, added to this day" : "Needs a connection. You can still add a stop below."}</span>
          </span>
        </button>
      )}
      <form onSubmit={save} className="space-y-3">
        {trip.days.length > 1 && (
          <div>
            <span className={labelCls}>{stop ? "Day (move it to another day)" : "Day"}</span>
            <div ref={dayChips} className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-0.5" role="radiogroup" aria-label="Day">
              {trip.days.map((_, i) => {
                const n = i + 1;
                return (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={toDay === n}
                    data-on={toDay === n || undefined}
                    onClick={() => setToDay(n)}
                    className={cn("shrink-0 min-h-11 px-3.5 rounded-full border t-label font-semibold whitespace-nowrap", toDay === n ? "bg-orbit-600 border-orbit-600 text-white" : "bg-card border-line text-ink")}
                  >
                    Day {n} · {fmtMonthDay(dayDate(trip, n))}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div>
          <label className={labelCls} htmlFor="stop-place">
            Stop name
          </label>
          <input
            id="stop-place"
            required
            maxLength={90}
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            placeholder="Search a place, or type a name"
            autoComplete="off"
            aria-describedby={nameHits.length ? "stop-place-hits" : undefined}
            className={inputCls}
          />
          {nameHits.length > 0 && (
            <div id="stop-place-hits" className="mt-1.5 rounded-2xl border border-line overflow-hidden" role="group" aria-label="Places that match">
              {nameHits.map((h, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setPlace(h.label);
                    setPickedName(h.label);
                    setCoords(h.coords);
                    setNameHits([]);
                  }}
                  className="w-full min-h-14 px-3 py-2 flex items-center gap-3 text-left bg-card hover:bg-well border-t border-line first:border-t-0 transition"
                >
                  <span className="w-9 h-9 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
                    <Icon name="pin" className="w-4 h-4" strokeWidth={2} />
                  </span>
                  <span className="min-w-0">
                    <span className="block t-body font-semibold text-ink truncate">{h.label}</span>
                    <span className="block t-label text-muted truncate">{h.detail}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {coords && pickedName === place && (
            <p className="mt-1.5 t-label font-semibold text-orbit-700 flex items-center gap-1.5">
              <Icon name="pin" className="w-3.5 h-3.5" strokeWidth={2.2} />
              Pinned on the map
            </p>
          )}
        </div>
        <div className="space-y-3">
          <div className="min-w-0">
            <label className={labelCls} htmlFor="stop-time">
              Time
            </label>
            <div className="flex items-stretch gap-1.5">
              <button type="button" onClick={() => setTime(nudgeTime(time, -15))} aria-label="15 minutes earlier" className="w-11 shrink-0 rounded-xl border border-control bg-card t-label font-semibold text-ink">
                −15
              </button>
              <input id="stop-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={cn(inputCls, timeCls, "min-w-0 text-center")} />
              <button type="button" onClick={() => setTime(nudgeTime(time, 15))} aria-label="15 minutes later" className="w-11 shrink-0 rounded-xl border border-control bg-card t-label font-semibold text-ink">
                +15
              </button>
            </div>
            {!stop && typedTime === null && <p className="t-label text-muted mt-1">{suggested.why}</p>}
          </div>
          <div className="min-w-0">
            <label className={labelCls} htmlFor="stop-closes">
              Closes at (optional)
            </label>
            <input id="stop-closes" type="time" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} className={cn(inputCls, timeCls)} />
          </div>
        </div>

        <div className="rounded-2xl border border-line p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="t-label font-semibold text-muted inline-flex items-center gap-1.5">
              <Icon name="pin" className="w-4 h-4" strokeWidth={1.9} />
              Map location
            </span>
            {coords ? (
              <span className="flex items-center gap-2 min-w-0">
                <a href={mapsPlaceUrl({ place, coords })} target="_blank" rel="noopener noreferrer" className="t-label font-semibold text-orbit-600 truncate">
                  {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                </a>
                <button type="button" onClick={() => setCoords(null)} className="t-label font-semibold text-danger shrink-0">
                  Clear
                </button>
              </span>
            ) : (
              <span className="t-label text-muted">Not on the map yet</span>
            )}
          </div>
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  find();
                }
              }}
              placeholder={place ? `Search “${place.slice(0, 24)}”` : "Search a place"}
              aria-label="Find on map"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-well border border-control text-base focus:outline-none focus:border-orbit-500"
            />
            <button type="button" onClick={find} disabled={searching || !(query || place).trim()} className={buttonCls({ variant: "primary", size: "md", className: "shrink-0" })}>
              {searching ? "…" : "Find"}
            </button>
          </div>
          {searchErr && <p className="t-label font-semibold text-gold-800">{searchErr}</p>}
          {hits && hits.length > 0 && (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {hits.map((h, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setCoords(h.coords);
                    setHits(null);
                    setQuery("");
                    if (!place.trim()) setPlace(h.label);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg bg-well hover:bg-orbit-50 border border-line"
                >
                  <span className="block t-label font-semibold text-ink truncate">{h.label}</span>
                  <span className="block t-label text-muted truncate">{h.detail}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="w-full min-h-11 flex items-center justify-between gap-2 t-label font-semibold text-orbit-700">
          <span>{more ? "Fewer details" : "More details: note, tickets, drive time"}</span>
          <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", more && "rotate-180")} strokeWidth={2.4} />
        </button>
        {(tags.trim() || closesAt) && <Chips chips={stopChips({ id: "", time, place, note: "", chips: textToChips(tags), closesAt: closesAt || null })} />}

        {more && (
          <>
        <div>
          <label className={labelCls} htmlFor="stop-tags">
            Things to know (comma separated)
          </label>
          <input id="stop-tags" maxLength={160} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Entry ticket, Dress code" className={inputCls} />
        </div>

        <div>
          <label className={labelCls} htmlFor="stop-note">
            Note (optional)
          </label>
          <input id="stop-note" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g., Bring ID for entry" className={inputCls} />
        </div>

        {!isLast && (
          <div>
            <span className={labelCls}>Drive to {nextStop ? `“${nextStop.place.slice(0, 28)}”` : "the next stop"} (optional — replaces the ≈ estimate)</span>
            <div className="grid grid-cols-3 gap-2">
              <input aria-label="Kilometres" inputMode="numeric" value={legKm} onChange={(e) => setLegKm(e.target.value.replace(/\D/g, ""))} placeholder="km" className={inputCls} />
              <input aria-label="Hours" inputMode="numeric" value={legH} onChange={(e) => setLegH(e.target.value.replace(/\D/g, ""))} placeholder="hours" className={inputCls} />
              <input aria-label="Minutes" inputMode="numeric" value={legM} onChange={(e) => setLegM(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="min" className={inputCls} />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <span className={labelCls}>Tickets for this stop</span>
          {linked.map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-orbit-50 t-label">
              <span className="font-semibold text-orbit-800 truncate">
                <Icon name="ticket" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                {d.title}
              </span>
              <button type="button" onClick={() => linkDoc(trip, d, null)} className="t-label font-semibold text-muted hover:text-danger shrink-0">
                Unlink
              </button>
            </div>
          ))}
          {attachable.length > 0 ? (
            <select value={attach} onChange={(e) => setAttach(e.target.value)} aria-label="Attach a Vault document" className={selectCls}>
              <option value="">{linked.length ? "+ Attach another Vault document" : "+ Attach a Vault document"}</option>
              {attachable.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          ) : (
            !linked.length && <p className="t-label text-muted">Add tickets in the Vault, then link them here.</p>
          )}
        </div>

          </>
        )}

        <button type="submit" disabled={!place.trim()} className={primaryBtn}>
          {stop ? "Save stop" : "Add to the day"}
        </button>
        {stop && (
          <button type="button" onClick={remove} className="w-full py-2 t-label font-semibold text-danger">
            Remove stop
          </button>
        )}
      </form>
    </Sheet>
  );
}

function DaySheet({ day, onClose }: { day: number; onClose: () => void }) {
  const { trip } = useTripData();
  const [title, setTitle] = useState(trip.days[day - 1]?.title ?? "");
  const [stay, setStay] = useState(trip.days[day - 1]?.stay ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    const days = trip.days.map((d, i) => (i === day - 1 ? editedDay(d, title.trim() || `Day ${day}`, stay.trim() || undefined) : d));
    await repo().updateTrip(trip.id, { days });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`Day ${day} · ${fmtMonthDay(dayDate(trip, day))}`}>
      <form onSubmit={save} className="space-y-3.5">
        <div>
          <label className={labelCls} htmlFor="day-title">
            Route for the day
          </label>
          <input id="day-title" autoFocus maxLength={70} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Old town → Harbour → Beach" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="day-stay">
            Night stay
          </label>
          <input id="day-stay" maxLength={50} value={stay} onChange={(e) => setStay(e.target.value)} placeholder="e.g., Harbour hotel" className={inputCls} />
        </div>
        <button type="submit" className={primaryBtn}>
          Save
        </button>
      </form>
    </Sheet>
  );
}

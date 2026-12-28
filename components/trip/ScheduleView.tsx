"use client";

import { notifyTrip } from "@/lib/push";
import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { aheadNow, lateLine, latestSafeExit, liveDelay, probablyOver, ruleSuggestions, shiftPlan, type LateFix, type LateSuggestion, type Level } from "@/lib/cutoff";
import { aiLateAdvice } from "@/lib/late/ai";
import { openUnlock } from "@/lib/paywall";
import { tripHasPro } from "@/lib/plans";
import { withTimes } from "@/lib/reorder";
import { dayDate, fmtCountdown, fmtDateRange, fmtDuration, fmtMinutes, fmtMonthDay, fmtTime, fmtWeekdayMonthDay, minutesOf, sortStops, tripEndISO, tripPhase } from "@/lib/dates";
import { cachedPlaces, dayRoute, fmtKm, fmtLeg, fmtRoute, mapsDirectionsUrl, mapsPlaceUrl, nearestKnownCoords, parseLatLng, searchPlaces, type PlaceHit } from "@/lib/geo";
import { dayTotals } from "@/lib/dayNumbers";
import { isRoadMode, legWay } from "@/lib/travel";
import { inUnit, toKm, unitWord } from "@/lib/units";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { liveStop } from "@/lib/liveStop";
import { clock, fitDay, nudgeTime, suggestTime } from "@/lib/stopTime";
import { meetingPointsOn } from "@/lib/location/meetingPoint";
import { hoursAndMinutes, legFromForm, minutesFrom } from "@/lib/stopTiming";
import { dayInput, type DayTiming } from "@/lib/routing";
import { useBlobUrl, useNow, useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { currentTrip, deleteStop, linkDoc, linksOf, moveStopToDay, patchStop, patchStopNow, restoreStop, saveStop } from "@/lib/ops";
import { switchTab, takeTripOpening } from "@/lib/router";
import { tripMinutes } from "@/lib/tripClock";
import { repo } from "@/lib/repo";
import { chipParts, chipToneFor, VAULT_STYLE } from "@/lib/theme";
import type { Day, Destination, LatLng, Stop, StopChip, TripDoc } from "@/lib/types";
import { saveScroll, useTripUI } from "@/lib/ui-state";
import { dayPhotoPlaces, useDayPhotos, useTripPlace } from "@/lib/usePlacePhotos";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { destinationRange } from "@/lib/destinations";
import { PlanArt } from "../ui/EmptyArt";
import { TripCover } from "../ui/TripCover";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { SwitchRow } from "../ui/Toggle";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { canManage } from "@/lib/agency";
import { shortPlace } from "./placeName";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { DayFitBanner, DayFitSheet, useDayFits } from "./DayFit";
import { DocSheet } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { PinDrop } from "./PinDrop";
import { PlacePicker } from "./PlacePicker";
import { ReorderSheet } from "./ReorderSheet";
import { dayStay, dayTitle, editedDay, keptEnglish, stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { Chips, PanelHead, pinsToCheck, stopChips } from "./parts";
import { useTripData } from "./TripContext";
import { SwipeDone } from "./SwipeDone";
import { RollingNumber } from "../ui/SlidingTabs";

/** The title a new day gets ("Day 4 Highlights"): the DAY 4 chip already says it. */
const DEFAULT_TITLE = /^Day \d+ Highlights$/;

export function ScheduleView({ onMap, onImport }: { onMap: (day: number) => void; onImport: () => void }) {
  const { trip, user, docs, photos, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const now = useNow();
  const [ui, setUI] = useTripUI(trip.id);
  const [stopEdit, setStopEdit] = useState<{ stop: Stop | null; day: number; pin?: boolean; timing?: boolean } | null>(null);
  const [dayEdit, setDayEdit] = useState<number | null>(null);
  const [cutoffDay, setCutoffDay] = useState<number | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [editDoc, setEditDoc] = useState<TripDoc | null>(null);
  const [actionsFor, setActionsFor] = useState<{ stop: Stop; day: number } | null>(null);
  const [reorderDay, setReorderDay] = useState<number | null>(null);
  /** The days that do not fit their own times (organisers only), and the one opened */
  const fits = useDayFits(trip, canEdit, en);
  const [fitDay, setFitDay] = useState<number | null>(null);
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
    if (canEdit) setStopEdit({ stop, day: dayNum });
    else setActionsFor({ stop, day: dayNum });
  }
  // An empty plan for a trip named after a place can start from a list of places to see there
  const online = useOnline();
  const empty = trip.days.every((d) => !d.stops.length);
  // The place the trip is named after: the empty plan's list, and "Pick places nearby" when a day has no pins yet
  const place = useTripPlace(trip.name, online);
  // A photo of each day's own place for its card (the group's own photo from that day still comes first)
  const dayPlaces = useMemo(() => trip.days.map((d, i) => dayPhotoPlaces(sortStops(d.stops).map((s) => ({ place: stopPlace(s, true), coords: s.coords })), nearestKnownCoords(trip.days, i))), [trip.days]);
  const dayPhotos = useDayPhotos(dayPlaces, online);
  const [credits, setCredits] = useState(false);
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
    if (today && n < today) setPastOpen(true);
    setTimeout(() => list.current?.querySelector(`[data-day="${n}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  }
  /** A day pill shows just that day; "All" (or nothing picked) shows every day card. */
  const only: number | null = typeof ui.day === "number" ? Math.min(total, Math.max(1, ui.day)) : null;
  // On a live trip the days gone by fold into one row, so today is at the top
  const [pastOpen, setPastOpen] = useState(false);
  const past = today && only === null ? today - 1 : 0;
  // One or two days gone by stay in the list as closed cards; more than that fold into one row, so today stays near the top
  const foldPast = past > 2;
  const shown = only !== null ? [only] : trip.days.map((_, i) => i + 1).filter((n) => !foldPast || pastOpen || n > past);
  /** Which day cards are open: today's to start with, then whatever the person opens or folds ("Open all" opens every day) */
  const [openList, setOpenList] = useState<number[] | null>(null);
  // Opened from its card on Home: the day cards rise in one after another (lib/router viewMorph)
  const [rise] = useState(takeTripOpening);

  const docsByStop = useMemo(() => {
    const m = new Map<string, TripDoc[]>();
    for (const d of docs) if (d.stopId) m.set(d.stopId, [...(m.get(d.stopId) ?? []), d]);
    return m;
  }, [docs]);

  // The time where the trip is, not on this phone (lib/tripClock.ts)
  const nowMin = tripMinutes(trip, now);

  // During the trip, the stop that's on now (or next) comes before the list of days
  const liveStops = useMemo(() => (today ? sortStops(trip.days[today - 1]?.stops ?? []) : []), [trip.days, today]);
  const current = useMemo(() => liveStop(trip, now), [trip, now]);

  // The dock's "Add a stop" (trip page) opens the stop sheet here
  useEffect(() => {
    if (ui.addStopDay === null) return;
    setStopEdit({ stop: null, day: Math.min(total, Math.max(1, ui.addStopDay)) });
    setUI({ addStopDay: null });
  }, [ui.addStopDay, total, setUI]);

  /** A date bubble shows just that day; "Show all days" brings the list back */
  function pickDay(n: number | null) {
    setUI({ day: n === null ? "all" : n });
    setTimeout(() => list.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 30);
  }

  /** A tap on a day's header opens or folds it in place (today and a picked day start open) */
  function toggle(dayNum: number) {
    const toggled = opened.includes(dayNum);
    setOpenList(toggled ? opened.filter((d) => d !== dayNum) : [...opened, dayNum]);
    // Folding a long day back up: keep its card on screen instead of leaving you further down the list
    setTimeout(() => list.current?.querySelector(`[data-day="${dayNum}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 400);
  }
  /** A stop just saved is on screen: its day opens if it was folded */
  function showDay(dayNum: number) {
    if (opened.includes(dayNum)) return;
    setOpenList([...opened, dayNum]);
    setTimeout(() => list.current?.querySelector(`[data-day="${dayNum}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 400);
  }
  /** The date on a day card: "SUN" over "27" */
  function tileOf(n: number): { wd: string; dn: string } {
    const d = dayDate(trip, n);
    return { wd: d.toLocaleDateString("en-US", { weekday: "short" }), dn: String(d.getDate()) };
  }

  const opened = openList ?? (today ? [today] : []);
  const allOpen = total > 0 && trip.days.every((_, i) => opened.includes(i + 1));
  /** Each day's picture: a photo the group took that day, newest stop first; else a drawn scene */
  const thumbs = useMemo(() => {
    const out: (string | null)[] = trip.days.map(() => null);
    const dayOfStop = new Map<string, number>();
    trip.days.forEach((d, i) => d.stops.forEach((s) => dayOfStop.set(s.id, i)));
    const sorted = photos.slice().sort((x, y) => (x.takenAt ?? x.uploadedAt) - (y.takenAt ?? y.uploadedAt));
    for (const p of sorted) {
      const i = p.stopId && dayOfStop.has(p.stopId) ? dayOfStop.get(p.stopId)! : p.day ? p.day - 1 : -1;
      if (i >= 0 && i < out.length && !out[i]) out[i] = p.thumbKey;
    }
    return out;
  }, [trip.days, photos]);

  /** The place photos actually on the cards, for the credits sheet */
  const shownDayPhotos = useMemo(() => {
    const seen = new Set<string>();
    return dayPhotos.filter((p, i): p is NonNullable<typeof p> => !!p && !thumbs[i] && !seen.has(p.source) && !!seen.add(p.source));
  }, [dayPhotos, thumbs]);

  const cutoffStops = cutoffDay ? sortStops(trip.days[cutoffDay - 1]?.stops ?? []) : [];

  // Each day's content as text, so a day card re-renders only when its own day changed
  const daySigs = useMemo(() => trip.days.map((d) => JSON.stringify(d)), [trip.days]);
  /** "Meet at Gate 2 parking, 5:30 PM": today's has its own card at the top of the plan */
  function meetLine(n: number): string | null {
    const points = meetingPointsOn(trip, n);
    if (!points.length) return null;
    return `Meet at ${points[0].name}${points[0].leavesAt ? `, leaves ${fmtTime(points[0].leavesAt)}` : ""}${points.length > 1 ? `, and ${points.length - 1} more` : ""}`;
  }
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
    checkPin: (stop, n) => setStopEdit({ stop, day: n, pin: true }),
    toggle: (n) => toggle(n),
    only: (n) => pickDay(only === n ? null : n),
    editDay: (n) => setDayEdit(n),
    map: (n) => onMap(n),
    fit: (n) => setFitDay(n),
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
      checkPin: (stop, n) => actsNow.current!.checkPin(stop, n),
      toggle: (n) => actsNow.current!.toggle(n),
      only: (n) => actsNow.current!.only(n),
      editDay: (n) => actsNow.current!.editDay(n),
      map: (n) => actsNow.current!.map(n),
      fit: (n) => actsNow.current!.fit(n),
    }),
    [],
  );

  // No stops anywhere yet: one card that says how to fill the plan, instead of a column of empty days
  if (empty && !canEdit) {
    return (
      <div className="bg-card rounded-3xl border border-line shadow-xs px-5 py-6 text-center">
        <h2 className="t-headline text-ink">The plan is on its way</h2>
        <p className="t-body text-muted mt-1.5">{trip.agency?.name ?? "Your agency"} is still putting it together. It shows here as soon as it&apos;s ready.</p>
      </div>
    );
  }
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
        {stopEdit && <StopSheet key={`new-${stopEdit.day}`} stop={null} day={stopEdit.day} onSaved={showDay} onClose={() => setStopEdit(null)} />}
      </>
    );
  }

  return (
    <>
      {empty && <ImportBanner onImport={onImport} />}
      {today !== null && current?.stop && (only === null || only === today) && (
        <NowCard key={current.stop.id} stop={current.stop} here={current.here} nowMin={current.nowMin} day={today} en={en} docs={docsByStop.get(current.stop.id) ?? NO_DOCS} acts={acts} canEdit={canEdit} />
      )}
      <PanelHead title={only !== null ? `Day ${only}` : "Trip plan"} className="-mb-1.5">
        <span className="flex items-center gap-0.5 -mr-1.5 shrink-0">
          {!empty && canEdit && (
            <button type="button" onClick={onImport} className="min-h-11 px-1.5 t-label font-semibold text-orbit-600 dark:text-orbit-300">
              Import a plan
            </button>
          )}
          {!empty && canEdit && total > 1 && <span aria-hidden className="w-px h-3 bg-line" />}
          {only !== null ? (
            <button type="button" onClick={() => pickDay(null)} className="min-h-11 px-1.5 t-label font-semibold text-orbit-600 dark:text-orbit-300">
              Show all days
            </button>
          ) : (
            total > 1 && (
              <button type="button" onClick={() => {
                  setOpenList(allOpen ? [] : trip.days.map((_, i) => i + 1));
                  if (!allOpen) setPastOpen(true);
                }} className="min-h-11 px-1.5 t-label font-semibold text-orbit-600 dark:text-orbit-300">
                {allOpen ? "Close all" : "Open all"}
              </button>
            )
          )}
        </span>
      </PanelHead>

      {stays.length > 0 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5" role="group" aria-label="Places on this trip">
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

      {/* The days, a card each: the date on the left, a coloured edge for where the day stands */}
      <div ref={list} className={cn("relative space-y-3", rise && "trip-rise")}>
        {foldPast && (
          <button
            type="button"
            onClick={() => setPastOpen((o) => !o)}
            aria-expanded={pastOpen}
            className="relative z-[1] w-full min-h-11 pl-3 pr-3.5 rounded-full bg-well text-muted t-label font-semibold flex items-center gap-2"
          >
            <Icon name="check" className="w-4 h-4 shrink-0" strokeWidth={2.6} />
            <span className="flex-1 text-left">
              {past} {past === 1 ? "day" : "days"} done
            </span>
            {pastOpen ? "Hide" : "Show"}
            <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", pastOpen && "rotate-180")} strokeWidth={2.4} />
          </button>
        )}
        {shown.map((dayNum) => {
          const isToday = dayNum === today;
          const forced = only !== null;
          const st = stayOf(dayNum);
          return (
            <DayCard
              key={dayNum}
              dayNum={dayNum}
              day={trip.days[dayNum - 1]}
              fit={fits[dayNum - 1]}
              meet={isToday ? null : meetLine(dayNum)}
              sig={daySigs[dayNum - 1]}
              date={fmtWeekdayMonthDay(dayDate(trip, dayNum))}
              isToday={isToday}
              status={phase.phase === "done" || (today !== null && dayNum < today) ? "done" : isToday ? "live" : "upcoming"}
              open={forced || opened.includes(dayNum)}
              tile={tileOf(dayNum)}
              forced={forced}
              en={en}
              online={online}
              stay={st}
              stayKey={st ? `${st.d.id}:${st.d.name}:${st.range.from}-${st.range.to}:${st.d.coords?.lat ?? ""}` : ""}
              live={isToday ? { nowMin } : null}
              shiftNote={isToday ? shiftNote(dayNum) : null}
              docsByStop={docsByStop}
              thumbKey={thumbs[dayNum - 1]}
              placeThumb={thumbs[dayNum - 1] ? null : (dayPhotos[dayNum - 1]?.thumb ?? null)}
              acts={acts}
              canEdit={canEdit}
              progress={isToday && liveStops.length ? `${liveStops.filter((x) => x.done).length} of ${liveStops.length} done` : null}
            />
          );
        })}
      </div>
      {shownDayPhotos.length > 0 && (
        <button type="button" onClick={() => setCredits(true)} className="mt-1 min-h-11 px-1 t-label font-semibold text-muted underline underline-offset-2">
          Photo credits
        </button>
      )}
      {credits && <PhotoCreditsSheet photos={shownDayPhotos} onClose={() => setCredits(false)} />}

      {stopEdit && (
        <StopSheet
          key={stopEdit.stop ? `edit-${stopEdit.stop.id}` : `new-${stopEdit.day}`}
          stop={stopEdit.stop}
          day={stopEdit.day}
          checkPin={!!stopEdit.pin}
          timing={!!stopEdit.timing}
          nearby={stopEdit.stop ? null : nearbyFor(stopEdit.day)}
          onPickNearby={(n, near) => {
            setStopEdit(null);
            setPickFor({ ...near, range: { from: n, to: n } });
          }}
          onSaved={showDay}
          onClose={() => setStopEdit(null)}
        />
      )}
      {fitDay !== null && (
        <DayFitSheet
          key={`fit-${fitDay}`}
          trip={trip}
          day={fitDay}
          en={en}
          onClose={() => setFitDay(null)}
          onEditStop={(stop) => {
            const day = fitDay;
            setFitDay(null);
            setStopEdit({ stop, day, timing: true });
          }}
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
          key={`acts-${actionsFor.stop.id}`}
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
        <CutoffSheet
          day={cutoffDay}
          // Today, a stop the group has clearly left is not shifted or checked, even if nobody ticked it (lib/cutoff.ts aheadNow)
          stops={cutoffDay === today ? aheadNow(cutoffStops, nowMin) : cutoffStops}
          isToday={cutoffDay === today}
          liveLate={cutoffDay === today ? lateBy(aheadNow(cutoffStops, nowMin), nowMin, en) : 0}
          onClose={() => setCutoffDay(null)}
        />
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
  /** A leg whose km can't be right: open the next stop's editor at its map pin */
  checkPin: (stop: Stop, day: number) => void;
  toggle: (day: number) => void;
  /** The date on a day card: show only that day (or all days again) */
  only: (day: number) => void;
  editDay: (day: number) => void;
  map: (day: number) => void;
  /** Open the timing check of a day that does not fit */
  fit: (day: number) => void;
}

const NO_DOCS: TripDoc[] = [];

/**
 * Live trip: where the group is now, or what's next, above everything else in the plan.
 * One detail that can't wait stays in view (the ticket to show, a closing time, a rule); the rest is behind a tap.
 */
function NowCard({ stop, here, nowMin, day, en, docs, acts, canEdit }: { stop: Stop; here: boolean; nowMin: number; day: number; en: boolean; docs: TripDoc[]; acts: DayActions; canEdit: boolean }) {
  const [more, setMore] = useState(false);
  const over = canEdit && here && probablyOver(stop, nowMin);
  const place = stopPlace(stop, en);
  const note = stopNote(stop, en);
  const chips = stopChips(stop);
  const rank = (c: StopChip) => ({ rose: 0, amber: 1 })[(c.tone ?? chipToneFor(c.text)) as string] ?? 2;
  const urgent = [...chips].sort((a, b) => rank(a) - rank(b)).find((c) => rank(c) < 2);
  const ticket = docs.find((d) => d.code) ?? docs[0];
  const restDocs = docs.filter((d) => d !== ticket);
  // The ticket wins the one line; the urgent rule takes it when there's no ticket
  const restChips = chips.filter((c) => ticket || c !== urgent);
  const rest = restDocs.length + restChips.length + (note ? 1 : 0);
  const good = here && !over;
  return (
    <section aria-label={here ? "Here now" : "Next stop"} className="bg-card rounded-card p-4 shadow-lift dark:border dark:border-line">
      <div className="flex items-center gap-2">
        <span className={cn("t-overline", good ? "text-success" : "text-gold-800")}>{over ? "Done with this stop?" : here ? "Here now" : `Next · ${fmtCountdown(nowMin, minutesOf(stop.time))}`}</span>
        <span className="ml-auto t-label text-muted whitespace-nowrap">{fmtTime(stop.time)}</span>
        <button type="button" onClick={() => acts.stopActions(stop, day)} aria-label={`Actions for ${place}`} className="w-11 h-11 -my-3 -mr-3 -ml-1 rounded-full text-muted hover:text-ink flex items-center justify-center">
          <Icon name="more" className="w-4 h-4" strokeWidth={2.6} />
        </button>
      </div>
      <h2 className="mt-1.5 t-headline text-ink text-pretty [overflow-wrap:anywhere]">
        <button type="button" onClick={() => acts.tapStop(stop, day)} className="text-left">
          {place}
        </button>
      </h2>
      {ticket ? (
        <button type="button" onClick={() => acts.viewDoc(ticket)} className="min-h-11 w-full text-left t-label font-semibold text-gold-800 flex items-center gap-2">
          <Icon name={VAULT_STYLE[ticket.category]?.icon ?? "ticket"} className="w-4 h-4 shrink-0" strokeWidth={2} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{ticket.code ? `Show booking ${ticket.code}` : `Show ${ticket.title}`}</span>
        </button>
      ) : (
        urgent && <Chips chips={[urgent]} className="mt-2" />
      )}
      {rest > 0 && (
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="min-h-11 t-label font-semibold text-muted inline-flex items-center gap-1">
          {more ? "Hide details" : `${rest} more detail${rest === 1 ? "" : "s"}`}
          <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", more && "rotate-180")} strokeWidth={2.4} />
        </button>
      )}
      {more && (
        <div className="pb-1 space-y-2">
          {note && <p className="t-label text-muted whitespace-pre-line">{note}</p>}
          <Chips chips={restChips} />
          {restDocs.map((d) => (
            <button key={d.id} type="button" onClick={() => acts.viewDoc(d)} className="min-h-11 w-full text-left t-label font-semibold text-orbit-600 flex items-center gap-2">
              <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-4 h-4 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{d.title}</span>
            </button>
          ))}
        </div>
      )}
      {/* One gold button: the thing to do now. It is Navigate, until the stop looks over; then it is "Yes, done". */}
      <div className={cn("mt-3 flex flex-wrap gap-2.5", over && "flex-row-reverse")}>
        <a href={mapsPlaceUrl(stop)} target="_blank" rel="noopener noreferrer" className={cn("press min-h-11 rounded-xl t-body inline-flex items-center justify-center gap-2 whitespace-nowrap", over ? QUIET_ACTION : MAIN_ACTION)}>
          <Icon name="navigate" className="w-[18px] h-[18px]" strokeWidth={2} />
          Navigate
        </a>
        {canEdit && (
          <button type="button" onClick={() => acts.toggleDone(stop)} aria-label={`${over ? "Yes, done" : "Mark done"}: ${place}`} className={cn("press min-h-11 rounded-xl t-body inline-flex items-center justify-center gap-2 whitespace-nowrap", over ? MAIN_ACTION : QUIET_ACTION)}>
            {over ? "Yes, done" : "Mark done"}
          </button>
        )}
      </div>
    </section>
  );
}

/** The gold button of a card, and the outlined one beside it */
const MAIN_ACTION = "flex-1 px-3 bg-gold-400 text-ongold font-bold";
const QUIET_ACTION = "px-4 border border-control text-ink hover:bg-well transition";

type DayStatus = "done" | "live" | "upcoming";

/**
 * A coloured edge says where a day stands: green for today, gold for the days ahead, grey for days gone by.
 * Red is left for what needs attention (a closing time missed, "No phones", deleting), so a finished trip
 * doesn't look like errors.
 */
const DAY_LOOK: Record<DayStatus, { edge: string; weekday: string; word: string }> = {
  upcoming: { edge: "bg-gold-400", weekday: "text-muted", word: "Coming up" },
  live: { edge: "bg-success", weekday: "text-success", word: "Today" },
  done: { edge: "bg-control", weekday: "text-muted", word: "Done" },
};

/** The dashed line that joins a day's stops, behind the dots */
const DASHED = { background: "repeating-linear-gradient(var(--color-line) 0 4px, transparent 4px 8px)" };

interface DayCardProps {
  dayNum: number;
  day: Day;
  /** Set when the day does not fit its own times (lib/routing/fit.ts) */
  fit: DayTiming | null;
  /** Where the group meets that day, in a line */
  meet: string | null;
  /** The day's content as text: cards compare this rather than the object, which every sync replaces */
  sig: string;
  date: string;
  /** The date on the card: weekday and day of the month */
  tile: { wd: string; dn: string };
  /** Today only: "1 of 4 stops done" */
  progress: string | null;
  isToday: boolean;
  /** Where the day stands: it colours the tile, the card's edge and its chip */
  status: DayStatus;
  open: boolean;
  forced: boolean;
  en: boolean;
  online: boolean;
  stay?: { d: Destination; range: { from: number; to: number } };
  stayKey: string;
  /** Today only: the stop happening now or next, and the clock */
  live: { nowMin: number } | null;
  shiftNote: string | null;
  docsByStop: Map<string, TripDoc[]>;
  /** A photo from that day for the card's picture, or null for a drawn scene */
  thumbKey: string | null;
  /** With no photo of the group's own: a photo of the day's place (a web address), or null */
  placeThumb: string | null;
  acts: DayActions;
  /** False for a traveller on an agency trip: the day is there to read */
  canEdit: boolean;
}

/** A stop's rule chips in one quiet line: warnings keep their colour, the rest are grey. The stop itself lists them in full. */
function QuietChips({ chips }: { chips: StopChip[] }) {
  return (
    <span className="w-full t-caption font-semibold text-muted">
      {chips.map((c, i) => {
        const tone = c.tone ?? chipToneFor(c.text);
        const { icon, label } = chipParts(c.text);
        return (
          <span key={i} className={cn(tone === "rose" ? "text-danger" : tone === "amber" ? "text-gold-800" : "")}>
            {i > 0 && <span className="text-muted"> · </span>}
            {/* a short chip ("Closes 2:00 PM") stays on one line */}
            <span className={cn(label.trim().length <= 18 && "whitespace-nowrap")}>
            {icon && <Icon name={icon} className="inline w-3 h-3 -mt-0.5 mr-0.5" strokeWidth={2.2} />}
            {label.trim()}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** "4:00 AM" -> { hm: "4:00", ap: "AM" } for the compact time pill; a 24-hour "15:10" stays whole. */
function timeParts(hhmm: string): { hm: string; ap: string } {
  const t = fmtTime(hhmm);
  const m = /^(\S+)\s+(AM|PM)$/i.exec(t);
  return m ? { hm: m[1], ap: m[2] } : { hm: t, ap: "" };
}

/** The picture on a day card: the group's photo from that day, else a photo of the day's place, else a scene drawn from its places */
function DayThumb({ thumbKey, placeThumb, title }: { thumbKey: string | null; placeThumb: string | null; title: string }) {
  const url = useBlobUrl(thumbKey);
  // A place photo that fails to load (offline, removed) gives way to the drawn scene
  const [broken, setBroken] = useState<string | null>(null);
  const web = placeThumb && broken !== placeThumb ? placeThumb : null;
  return (
    <span aria-hidden className="relative block w-16 h-12 rounded-xl overflow-hidden bg-well shrink-0">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="absolute inset-0 w-full h-full object-cover" />
      ) : web ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={web} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(web)} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <TripCover trip={{ name: title, days: [] }} className="absolute inset-0" />
      )}
    </span>
  );
}

/** Where the group is (the last stop whose time has come) and the next one to reach, with the drive between them. */
function headingTo(stops: Stop[], legs: ReturnType<typeof dayRoute>["legs"], nowMin: number): { next: Stop; drive: number | null } | null {
  let at = -1;
  stops.forEach((s, i) => {
    if (s.done || minutesOf(s.time) <= nowMin) at = i;
  });
  const to = stops.findIndex((s, i) => i > at && !s.done);
  if (at < 0 || to < 0) return null;
  let drive: number | null = 0;
  for (let i = at; i < to; i++) {
    const leg = legs[i];
    drive = drive === null || !leg || leg.suspect ? null : drive + leg.minutes;
  }
  return { next: stops[to], drive };
}

function dayLateLine(stops: Stop[], legs: ReturnType<typeof dayRoute>["legs"], nowMin: number, en: boolean) {
  const go = headingTo(stops, legs, nowMin);
  return go ? lateLine(go.next, shortPlace(stopPlace(go.next, en)), go.drive, nowMin) : null;
}

/** How late the group is now: behind the plan at the next stop, or behind once the drive is counted. Rounded up to 5 min. */
function lateBy(stops: Stop[], nowMin: number, en: boolean): number {
  const go = headingTo(stops, dayRoute(stops).legs, nowMin);
  const late = go ? (dayLateLine(stops, dayRoute(stops).legs, nowMin, en)?.late ?? 0) : liveDelay(stops, nowMin);
  return Math.ceil(late / 5) * 5;
}

const DayCard = memo(
  function DayCard({ dayNum, day, fit, meet, date, tile, isToday, status, open, forced, en, online, stay, live, shiftNote, docsByStop, thumbKey, placeThumb, acts, canEdit, progress }: DayCardProps) {
    const look = DAY_LOOK[status];
    const unit = useDistanceUnit();
    // A folded day draws only its header; its stops are made the first time it opens (a long trip stays quick)
    const [seen, setSeen] = useState(open);
    if (open && !seen) setSeen(true);
    const data = day;
    const stops = sortStops(data.stops);
    const route = dayRoute(stops);
    const exit = latestSafeExit(stops);
    const doneCount = stops.filter((s) => s.done).length;
    const firstOpenId = stops.find((s) => !s.done)?.id;
    // The live day counts down: the km of the legs still to drive (to a stop that isn't done yet)
    const kmLeft = isToday ? route.legs.reduce((t, l, i) => t + (l && !l.suspect && !stops[i + 1]?.done ? l.km : 0), 0) : 0;
    const title = dayTitle(data, en);
    const named = title && !DEFAULT_TITLE.test(title) ? title : "";
    const offerPick = !!stay && online && dayNum === stay.range.from && !stops.length;
    // A leg whose km can't be right (a pin in the wrong place) is left out of the total and counted as a pin to check
    // (with the organiser's own track counted, when the day has one)
    const kmText = route.known ? fmtRoute(dayTotals(data), unit) : "";
    const sub = stops.length ? [progress ?? `${stops.length} stop${stops.length === 1 ? "" : "s"}`, kmText].filter(Boolean).join(" · ") : "Nothing planned yet";
    // Without a route name of its own, the day is called by its places
    const places = stops.map((x) => stopPlace(x, en).split(/\s[—–-]\s|,|\(/)[0].trim()).filter(Boolean);
    const heading = named || (places.length ? places.slice(0, 3).join(" · ") : date);
    const lateRow = isToday && doneCount < stops.length ? "today" : exit && status !== "done" ? "exit" : null;
    const line = isToday && live ? dayLateLine(stops, route.legs, live.nowMin, en) : null;
    return (
      <section data-day={dayNum} aria-labelledby={`day-h-${dayNum}`} className="relative scroll-mt-20">
        <div className={cn("relative isolate overflow-hidden bg-card rounded-card dark:border dark:border-line", status === "live" && "shadow-lift")}>
          <span aria-hidden className={cn("absolute left-0 inset-y-0 w-1", look.edge)} />
          <div className="relative grid grid-cols-[40px_minmax(0,1fr)] gap-3.5 items-center pl-[18px] pr-3.5 py-3 min-h-[68px]">
            {/* The date: a tap shows just this day (or every day again) */}
            <button
              type="button"
              onClick={() => acts.only(dayNum)}
              aria-pressed={forced}
              aria-label={forced ? "Show all days" : `Show only Day ${dayNum}, ${date}`}
              className={cn("relative z-[1] w-10 min-h-11 rounded-xl flex flex-col items-center justify-center press tabular-nums", forced && "bg-well")}
            >
              <span aria-hidden className={cn("t-overline leading-none", look.weekday)}>{tile.wd}</span>
              <span aria-hidden className={cn("t-display font-extrabold leading-none mt-1", status === "done" ? "text-ink/70" : "text-ink")}>{tile.dn}</span>
            </button>
            {/* The rest of the header opens and closes the day; its tap area covers the whole row */}
            <button type="button" onClick={() => acts.toggle(dayNum)} aria-expanded={open} aria-controls={`day-b-${dayNum}`} className="min-w-0 text-left grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center after:absolute after:inset-0 after:content-['']">
              <span className="min-w-0">
                <h2 id={`day-h-${dayNum}`} className={cn(status === "live" ? "t-title" : "t-body font-semibold", "text-pretty [overflow-wrap:anywhere]", status === "done" ? "text-ink/80" : "text-ink")}>
                  <span className="sr-only">
                    Day {dayNum}, {date}
                    {isToday ? ", today" : status === "done" ? ", done" : ""}
                    {": "}
                  </span>
                  {heading}
                </h2>
                <span className="mt-0.5 block min-w-0 t-label text-muted">
                  {status === "done" && stops.length > 0 && <span aria-hidden>Done · </span>}
                  {isToday && progress && route.known ? (
                    <>
                      {progress} · <RollingNumber value={Math.round(kmLeft)} format={(n) => fmtKm(Math.round(n), route.estimated, unit)} /> left
                    </>
                  ) : (
                    sub
                  )}
                  {route.suspect > 0 && (
                    <>
                      {" · "}
                      <span className="text-gold-800 font-semibold">{pinsToCheck(route.suspect)}</span>
                    </>
                  )}
                </span>
                {stay && (
                  <span className="mt-0.5 t-caption font-semibold text-orbit-600 flex items-center gap-1 min-w-0">
                    <Icon name="pin" className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{stay.d.name}</span>
                  </span>
                )}
                {meet && (
                  <span className="t-caption font-semibold text-gold-800 mt-0.5 flex items-center gap-1 min-w-0">
                    <Icon name="flag" className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{meet}</span>
                  </span>
                )}
                {fit && !open && (
                  <span className="t-caption font-semibold text-danger mt-0.5 flex items-center gap-1 min-w-0">
                    <Icon name="timer" className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                    <span className="min-w-0">{fit.headline}</span>
                  </span>
                )}
                {shiftNote && (
                  <span className="t-caption font-semibold text-gold-800 mt-0.5 flex items-center gap-1 min-w-0">
                    <Icon name="timer" className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                    <span className="min-w-0">{shiftNote}</span>
                  </span>
                )}
              </span>
              {/* A photo of the day when there is one; otherwise just the arrow */}
              <span className="flex items-center gap-2 shrink-0">
                {(thumbKey || placeThumb) && <DayThumb thumbKey={thumbKey} placeThumb={placeThumb} title={`${data.title} ${data.stops.map((s) => s.place).join(" ")}`} />}
                <Icon name="chevronDown" className={cn("w-[18px] h-[18px] text-control transition-transform", open ? "rotate-180" : "-rotate-90")} strokeWidth={2} />
              </span>
            </button>
          </div>

          <div id={`day-b-${dayNum}`} className="fold" data-open={open} inert={!open}>
            <div className="fold-in">
              {seen && <div>
                {canEdit && offerPick && stay && <PickNear name={stay.d.name} at={stay.d.coords ?? null} online={online} onPick={(at) => acts.pick({ title: stay.d.name, at, range: stay.range })} />}

                <div className="pl-[18px] pr-3.5 pb-3">
                  <div aria-hidden className="-mr-3.5 mb-2 border-t border-line" />
                  {fit && <DayFitBanner fit={fit} onOpen={() => acts.fit(dayNum)} className="mb-2" />}
                  {stops.length > 0 && (
                    <ol className="relative pt-0.5">
                      <span aria-hidden className="absolute left-[61px] top-4 bottom-5 w-0.5" style={DASHED} />
                      {stops.map((stop, idx) => {
                        const leg = route.legs[idx];
                        const next = stops[idx + 1];
                        const linked = docsByStop.get(stop.id) ?? [];
                        const place = stopPlace(stop, en);
                        const showLeg = !!next && !(leg && leg.km < 1 && !leg.suspect);
                        // "Car" on a stop says how the group gets to the next one: it goes on the line between them.
                        // So does the way the next stop's own name gives ("Trek to Phakding"): see lib/travel.ts
                        const chips = stopChips(stop);
                        const way = showLeg && next ? legWay(stop, next) : null;
                        const mode = way ? { chip: way.chip, word: way.word, road: isRoadMode(way.mode) } : null;
                        const allChips = chips.filter((c) => c !== mode?.chip);
                        const note = stopNote(stop, en);
                        const time = timeParts(stop.time);
                        // Which pin to check: when the legs on both sides of this stop look wrong, it's this stop's pin; otherwise the next one's
                        const pinOf = idx > 0 && route.legs[idx - 1]?.suspect ? stop : next;
                        const extras =
                          allChips.length > 0 || linked.length > 0 ? (
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {allChips.length > 0 && <QuietChips chips={allChips} />}
                              {linked.map((d) => (
                                <button
                                  key={d.id}
                                  type="button"
                                  onClick={() => acts.viewDoc(d)}
                                  className="relative min-h-6 px-2 py-0.5 rounded-lg bg-orbit-50 text-orbit-600 t-caption font-semibold max-w-full inline-flex items-center gap-1 text-left before:absolute before:-inset-y-2.5 before:inset-x-0 before:content-['']"
                                >
                                  <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-3 h-3 shrink-0" />
                                  {/* The ticket's whole name: it wraps rather than ending in "…" */}
                                  <span className="min-w-0 [overflow-wrap:anywhere]">{d.title}</span>
                                </button>
                              ))}
                            </div>
                          ) : null;
                        const name = (
                          <button type="button" onClick={() => acts.tapStop(stop, dayNum)} {...acts.longPress(stop, dayNum)} className="relative block w-full text-left select-none before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']">
                            <span className={cn("t-body font-semibold text-pretty [overflow-wrap:anywhere]", stop.done ? "text-muted" : "text-ink")}>{place}</span>
                            {note && <span className="block t-label text-muted line-clamp-2">{note}</span>}
                          </button>
                        );
                        return (
                          <li key={stop.id} data-stop={stop.id} className="relative scroll-mt-28">
                            {/* On the live day a stop can be swiped right to mark it done (the dot does the same) */}
                            <SwipeDone enabled={canEdit && isToday && !stop.done} hint={isToday && stop.id === firstOpenId} onDone={() => acts.toggleDone(stop)}>
                            <div className="grid grid-cols-[52px_20px_minmax(0,1fr)_28px] items-start py-1.5">
                              {/* The time as plain figures, set against the line of dots */}
                              <span className={cn("pr-2.5 flex flex-col items-end whitespace-nowrap tabular-nums", stop.done ? "text-muted" : "text-ink")}>
                                <span className="t-label font-semibold">{time.hm}</span>
                                {time.ap && <span className="t-caption leading-none text-muted">{time.ap}</span>}
                              </span>
                              <button
                                type="button"
                                onClick={() => acts.toggleDone(stop)}
                                aria-label={stop.done ? `Mark ${place} not done` : `Mark ${place} done`}
                                aria-pressed={!!stop.done}
                                disabled={!canEdit}
                                className="relative z-[1] w-11 h-11 -mx-3 -mt-2.5 flex items-center justify-center"
                              >
                                {stop.done ? (
                                  <span className="w-[18px] h-[18px] rounded-full bg-success text-white dark:text-orbit-900 flex items-center justify-center animate-pop">
                                    <Icon name="check" className="w-2.5 h-2.5" strokeWidth={3.6} />
                                  </span>
                                ) : (
                                  <span className="w-[18px] h-[18px] rounded-full bg-card border-2 border-control" />
                                )}
                              </button>
                              <div className="min-w-0 pl-2">
                                {name}
                                {extras}
                              </div>
                              <button
                                type="button"
                                onClick={() => acts.stopActions(stop, dayNum)}
                                aria-label={`Actions for ${place}`}
                                className="relative w-7 h-7 -mr-1 -mt-px justify-self-end rounded-full text-muted/70 hover:text-ink hover:bg-well flex items-center justify-center transition before:absolute before:-inset-2 before:content-['']"
                              >
                                <Icon name="more" className="w-4 h-4" strokeWidth={2.6} />
                              </button>
                            </div>
                            </SwipeDone>
                            {isToday && live && next && minutesOf(stop.time) <= live.nowMin && live.nowMin < minutesOf(next.time) && (
                              <div className="relative z-[1] flex items-center gap-1.5 -ml-1.5 my-0.5" role="note" aria-label={`Now, ${fmtMinutes(live.nowMin)}`}>
                                <span className="shrink-0 px-2 py-0.5 rounded-full bg-success text-white dark:text-orbit-900 t-caption font-bold tabular-nums shadow-[0_4px_10px_rgba(29,107,74,0.35)]">Now · {fmtMinutes(live.nowMin)}</span>
                                <span className="flex-1 h-0.5 rounded-full bg-success" />
                              </div>
                            )}
                            {showLeg && next && (
                              // The way to the next stop, on one small line: how ("Car") and how far, tapping opens directions.
                              // A km that can't be right for the times asks to check the next stop's pin instead.
                              <div className="pl-[80px] py-0.5 flex items-center gap-1.5 min-w-0">
                                {leg?.suspect && canEdit ? (
                                  <>
                                    {mode && (
                                      <span className="t-caption font-semibold text-muted inline-flex items-center gap-1 min-w-0">
                                        <Icon name={mode.road ? "car" : "navigate"} className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                                        <span className="truncate">{mode.word}</span>
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => acts.checkPin(pinOf, dayNum)}
                                      aria-label={`Check the map pin of ${stopPlace(pinOf, en)}: the distance doesn't fit the times`}
                                      className="relative shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gold-50 text-gold-800 t-caption font-bold before:absolute before:-inset-y-3 before:-inset-x-1 before:content-['']"
                                    >
                                      <Icon name="pin" className="w-3 h-3" strokeWidth={2.4} />
                                      Check pin
                                    </button>
                                  </>
                                ) : (
                                  <a
                                    href={mapsDirectionsUrl(stop, next, way?.mode)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Directions to ${stopPlace(next, en)}${mode ? `, by ${mode.word.toLowerCase()}` : ""}${leg && !leg.suspect ? `, ${fmtLeg(leg, unit)}` : ""}`}
                                    className="relative max-w-full inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orbit-50 text-orbit-600 dark:text-orbit-300 t-caption font-bold before:absolute before:-inset-y-3 before:-inset-x-1 before:content-['']"
                                  >
                                    {mode && <Icon name={mode.road ? "car" : "navigate"} className="w-3 h-3 shrink-0" strokeWidth={2.2} />}
                                    <span className="truncate">{[mode?.word, leg && !leg.suspect ? fmtLeg(leg, unit) : mode ? "" : "Directions"].filter(Boolean).join(" · ")}</span>
                                  </a>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  {canEdit && lateRow && stops.length > 0 && (
                    // When the group runs late: one quiet line that opens "Shift the day"
                    <button type="button" onClick={() => acts.cutoff(dayNum)} className="mt-1 w-full min-h-11 flex items-center justify-between gap-2 text-left">
                      <span className={cn("min-w-0 t-caption font-semibold flex items-start gap-1.5", line?.tone === "late" ? "text-danger" : "text-gold-800")}>
                        <Icon name="timer" className="w-3.5 h-3.5 shrink-0 mt-px" strokeWidth={2} />
                        {lateRow === "today" ? (
                          // From the clock and the drive; without a known drive it only offers to shift the day
                          <span className="min-w-0 text-pretty">{line?.text ?? "Running late?"}</span>
                        ) : (
                          <span>
                            Latest safe exit <span className="whitespace-nowrap">{fmtMinutes(exit!.minutes)}</span>
                          </span>
                        )}
                      </span>
                      <span className="t-caption font-bold text-orbit-600 whitespace-nowrap shrink-0">{lateRow === "today" ? "Shift the day ›" : "Running late?"}</span>
                    </button>
                  )}

                  {canEdit && <button
                    type="button"
                    onClick={() => acts.addStop(dayNum)}
                    aria-label={`Add a stop to Day ${dayNum}`}
                    className={cn("press w-full min-h-11 rounded-xl border border-dashed border-orbit-200 dark:border-line text-orbit-700 dark:text-orbit-300 t-caption font-bold inline-flex items-center justify-center gap-1", stops.length ? "mt-1.5" : "mt-0")}
                  >
                    <Icon name="plus" className="w-3.5 h-3.5" strokeWidth={2.8} />
                    Add a stop
                  </button>}

                  {stops.length > 0 && (
                    <div className="mt-1 flex items-center gap-1">
                      <button type="button" onClick={() => acts.editDay(dayNum)} disabled={!canEdit} className="flex-1 min-w-0 min-h-11 text-left t-caption text-muted flex items-center gap-1.5">
                        <Icon name="bed" className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
                        <span className="truncate">
                          Night stay · <span className="font-semibold text-ink">{dayStay(data, en) || "Not set"}</span>
                        </span>
                      </button>
                      {canEdit && stops.length > 1 && (
                        <button type="button" onClick={() => acts.reorder(dayNum)} aria-label={`Reorder Day ${dayNum}`} title="Reorder" className="w-11 h-11 rounded-full text-muted hover:text-ink hover:bg-well flex items-center justify-center shrink-0 transition">
                          <Icon name="reorder" className="w-[18px] h-[18px]" strokeWidth={2.2} />
                        </button>
                      )}
                      <button type="button" onClick={() => acts.map(dayNum)} aria-label={`Day ${dayNum} on the map`} title="Map" className="w-11 h-11 rounded-full text-muted hover:text-ink hover:bg-well flex items-center justify-center shrink-0 transition">
                        <Icon name="map" className="w-[18px] h-[18px]" strokeWidth={2} />
                      </button>
                    </div>
                  )}
                </div>
              </div>}
            </div>
          </div>
        </div>
      </section>
    );
  },
  (a, b) =>
    a.sig === b.sig &&
    a.fit?.headline === b.fit?.headline &&
    a.fit?.detail === b.fit?.detail &&
    a.meet === b.meet &&
    a.date === b.date &&
    a.tile.wd === b.tile.wd &&
    a.progress === b.progress &&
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
    a.thumbKey === b.thumbKey &&
    a.placeThumb === b.placeThumb &&
    a.acts === b.acts &&
    a.canEdit === b.canEdit &&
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

/** Navy card over an empty plan: bring a plan in from a PDF, a screenshot or a pasted message. Once the plan has stops, Import is a small link in the heading row. */
function ImportBanner({ onImport }: { onImport: () => void }) {
  return (
    <button
      type="button"
      onClick={onImport}
      className="press w-full text-left rounded-card py-3 pl-3.5 pr-3 bg-gradient-to-br from-hero to-orbit-600 dark:from-surface dark:to-hero text-white shadow-lift flex items-center gap-3 overflow-hidden relative"
    >
      <span aria-hidden className="absolute -right-[30px] -top-10 w-[140px] h-[140px] rounded-full border-2 border-gold-400/35" />
      <span className="w-9 h-9 rounded-xl bg-gold-400/15 flex items-center justify-center shrink-0">
        <Icon name="file" className="w-[18px] h-[18px] text-gold-400" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block t-label font-bold text-pretty">Have a booking PDF or a plan?</span>
        <span className="block t-caption text-hero-muted text-pretty">Import it and Orbit fills in the days.</span>
      </span>
      <span className="relative shrink-0 px-3 py-1.5 rounded-xl bg-gold-400 text-ongold t-caption font-bold">Import</span>
    </button>
  );
}

function PlanEmpty({ dates, placeName, onPick, onImport, onAdd }: { dates: string; placeName?: string; onPick: () => void; onImport: () => void; onAdd: () => void }) {
  return (
    <div className="bg-card rounded-3xl border border-line shadow-xs px-5 pt-5 pb-5 text-center">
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
    // Stops pushed past the end of the day keep their order and stay apart (fitDay); they all became 23:45
    const fitted = fitDay(plan.kept.map((k) => k.eta));
    const after = Object.fromEntries(plan.kept.map((k, i) => [k.stop.id, clock(fitted[i])]));
    const skipped = plan.skipped.map((st) => ({ stop: st, links: linksOf(st.id, { docs, photos, expenses, bookings }) }));
    const moved = plan.moved;
    try {
      const fresh = await currentTrip(trip.id);
      if (!fresh) return;
      const shift = { by: user.id, day, minutes: delay, stops: plan.kept.length + moved.length + skipped.length, at: Date.now() };
      await repo().updateTrip(trip.id, { days: withTimes(fresh.days, day, after), lastShift: shift }, fresh);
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
          if (now) await repo().updateTrip(trip.id, { days: withTimes(now.days, day, before), lastShift: now.lastShift?.at === shift.at ? null : now.lastShift ?? null }, now);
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
  const { trip, user, docs, photos, expenses, bookings, canEdit } = useTripData();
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

  // The places are pinned on the map: the one beside the days on a wide window, else the Map view
  function nearHere() {
    onClose();
    setUI(document.querySelector("[data-plan-aside]") ? { nearStop: stop.id } : { nearStop: stop.id, planView: "map", mapDay: day });
  }

  // Photos taken here open in the Photos section, on this stop's place tile
  const here = photos.filter((p) => p.stopId === stop.id && p.day === day).length;
  function seePhotos() {
    onClose();
    setUI({ photoStop: stop.id, photoDay: "all", photoBy: null, photoView: "day-stop" });
    // From the top, so the picked place tile is in view
    saveScroll(trip.id, "photos", 0);
    switchTab(trip.id, "photos");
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
          {canEdit && <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void later(15)} className="min-h-12 rounded-2xl border border-control bg-card t-body font-semibold text-ink">
              +15 min
            </button>
            <button type="button" onClick={() => void later(30)} className="min-h-12 rounded-2xl border border-control bg-card t-body font-semibold text-ink">
              +30 min
            </button>
          </div>}
          {!canEdit && stop.note && <p className="t-body text-ink whitespace-pre-line px-1">{stopNote(stop, en)}</p>}
          {!canEdit && stopChips(stop).length > 0 && <Chips chips={stopChips(stop)} />}
          <div className="bg-warmbg rounded-2xl border border-line divide-y divide-line overflow-hidden">
            {canEdit && trip.days.length > 1 && (
              <button type="button" onClick={() => setMoving(true)} className={row}>
                <Icon name="calendar" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
                <span className="flex-1">Move to another day</span>
                <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
              </button>
            )}
            {/* The agency and its leaders have no Expenses tab */}
            {!canManage(trip, user.id) && <button type="button" onClick={addExpense} className={row}>
              <Icon name="card" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
              <span className="flex-1">Add expense here</span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
            </button>}
            {here > 0 && (
              <button type="button" onClick={seePhotos} className={row}>
                <Icon name="image" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
                <span className="flex-1">Photos here</span>
                <span className="t-label font-semibold text-muted tabular-nums">{here}</span>
                <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
              </button>
            )}
            <button type="button" onClick={nearHere} className={row}>
              <Icon name="search" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
              <span className="flex-1">
                Near this stop
                <span className="block t-label font-medium text-muted">Toilets, water, cash, pharmacy, food</span>
              </span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
            </button>
            <a href={mapsPlaceUrl(stop)} target="_blank" rel="noopener noreferrer" onClick={onClose} className={row}>
              <Icon name="navigate" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
              <span className="flex-1">Navigate</span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
            </a>
            {canEdit && <button type="button" onClick={onEdit} className={row}>
              <Icon name="pencil" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={1.9} />
              <span className="flex-1">Edit all details</span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted" strokeWidth={2.2} />
            </button>}
          </div>
          {canEdit && <button type="button" onClick={() => void remove()} className="w-full min-h-12 rounded-2xl bg-danger-tint border border-danger-line text-danger t-body font-semibold">
            Delete stop
          </button>}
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
  checkPin = false,
  timing = false,
  nearby = null,
  onPickNearby,
  onSaved,
  onClose,
}: {
  stop: Stop | null;
  day: number;
  /** Opened from "Check pin": the distance to this stop didn't fit the times, so its map location comes first */
  checkPin?: boolean;
  /** Opened from a day that does not fit: its stay and travel times come into view */
  timing?: boolean;
  /** A new stop: well-known places around this day to pick from instead */
  nearby?: { title: string; at: LatLng } | null;
  onPickNearby?: (day: number, near: { title: string; at: LatLng }) => void;
  /** The day the stop is on now, so the plan can show it */
  onSaved?: (day: number) => void;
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
  const nowOnDay = phaseNow.phase === "live" && phaseNow.day === toDay ? tripMinutes(trip, new Date()) : null;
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
    const near = nearestKnownCoords(trip.days, toDay - 1);
    const known = cachedPlaces(q, near);
    if (known) {
      setNameHits(known.slice(0, 4));
      return;
    }
    // Keep earlier suggestions that still match while the new ones load
    setNameHits((prev) => prev.filter((h) => h.label.toLowerCase().includes(q.toLowerCase())));
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(q, near, ctrl.signal)
        .then((res) => !ctrl.signal.aborted && setNameHits(res.slice(0, 4)))
        .catch(() => !ctrl.signal.aborted && setNameHits([]));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, online, pickedName]);
  const sortedDay = sortStops(trip.days[day - 1].stops);
  const nextStop = stop ? sortedDay[sortedDay.findIndex((s) => s.id === stop.id) + 1] : undefined;
  const typedLeg = stop?.legOverride && nextStop && (!stop.legOverride.toStopId || stop.legOverride.toStopId === nextStop.id) ? stop.legOverride : null;
  // The distance is typed in this device's unit (km or miles) and saved in km
  const unit = useDistanceUnit();
  const [legKm, setLegKm] = useState(typedLeg ? String(Math.round(inUnit(typedLeg.km, unit))) : "");
  // The organiser's own time for the way there wins over the time typed with the km (lib/geo.ts legBetween)
  const ownLeg = stop?.legTime && nextStop && (!stop.legTime.toStopId || stop.legTime.toStopId === nextStop.id) ? stop.legTime : null;
  const legStart = hoursAndMinutes(ownLeg?.minutes ?? typedLeg?.minutes);
  const [legH, setLegH] = useState(legStart.h);
  const [legM, setLegM] = useState(legStart.m);
  const stayStart = hoursAndMinutes(stop?.stayMin);
  const [stayH, setStayH] = useState(stayStart.h);
  const [stayM, setStayM] = useState(stayStart.m);
  // A flight, train or boat keeps its time unless the organiser says otherwise (lib/routing/timing.ts dayInput)
  const fixedAlready = stop ? !!dayInput(trip.days[day - 1].stops).stops.find((s) => s.id === stop.id)?.fixed : false;
  const [fixed, setFixed] = useState(fixedAlready);
  const [attach, setAttach] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  /** Placing or moving the pin by hand on a map (PinDrop), for a place the search can't find */
  const [dropping, setDropping] = useState(false);
  const linked = stop ? docs.filter((d) => d.stopId === stop.id) : [];
  const attachable = docs.filter((d) => d.stopId !== stop?.id);
  const isLast = stop ? sortedDay.at(-1)?.id === stop.id : true;
  // A new stop needs a name and a time; the rest opens on demand (or when the stop already uses it).
  // One id for the sheet's whole life: a second tap saves the same stop again instead of adding another
  const [freshId] = useState(newId);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(() => !!stop && !!(stop.note || stop.chips?.length || stop.closesAt || typedLeg || ownLeg || stop.stayMin || stop.fixedTime || linked.length || timing));
  const dayChips = useRef<HTMLDivElement>(null);
  const pinBox = useRef<HTMLDivElement>(null);
  const timingBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dayChips.current?.querySelector("[data-on]")?.scrollIntoView({ block: "nearest", inline: "center" });
    if (!checkPin && !timing) return;
    const t = setTimeout(() => (checkPin ? pinBox : timingBox).current?.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    // Left as it was: keep the saved km exactly (miles and back again would drift)
    const km = typedLeg && legKm === String(Math.round(inUnit(typedLeg.km, unit))) ? typedLeg.km : toKm(Number(legKm), unit);
    const id = stop?.id ?? freshId;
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
      // Keep the leg only if the stop stays on its day: on a new day the next stop is a different one
      ...legFromForm(legKm ? km : null, minutesFrom(legH, legM), stop && toDay !== day ? null : following?.id),
      stayMin: minutesFrom(stayH, stayM),
      ...(fixed !== fixedAlready || stop?.fixedTime !== undefined ? { fixedTime: fixed } : {}),
    };
    if (busy) return;
    setBusy(true);
    try {
      await saveStop(trip, toDay, next);
      onSaved?.(toDay);
    } catch (err) {
      setBusy(false);
      return toastError(`Couldn't save: ${(err as Error).message}`);
    }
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
    <>
    {dropping && (
      <PinDrop
        title={place.trim() || "This stop"}
        tripId={trip.id}
        start={coords}
        near={nearestKnownCoords(trip.days, toDay - 1) ?? nearby?.at ?? null}
        others={sortStops(trip.days[toDay - 1]?.stops ?? []).filter((s) => s.coords && s.id !== stop?.id).map((s) => ({ name: shortPlace(s.place), coords: s.coords! }))}
        onPick={(c) => {
          setCoords(c);
          setHits(null);
          setSearchErr(null);
          setDropping(false);
        }}
        onClose={() => setDropping(false)}
      />
    )}
    <Sheet
      open
      guard
      onClose={onClose}
      snapPoints={["peek", "half", "full"]}
      title={stop ? "Edit stop" : "Add a stop"}
      footer={
        <div className="flex gap-2.5">
          <button type="button" onClick={onClose} className="press flex-1 min-h-12 rounded-full bg-well text-ink t-label font-semibold">
            Cancel
          </button>
          <button type="submit" form="stop-form" disabled={!place.trim()} className="press flex-1 min-h-12 rounded-full bg-orbit-700 dark:bg-orbit-600 text-white t-label font-semibold disabled:opacity-45">
            {stop ? "Save stop" : `Add to Day ${toDay}`}
          </button>
        </div>
      }
    >
      {!stop && onPickNearby && (nearby || !online) && (
        <button
          type="button"
          aria-disabled={!online || !nearby || undefined}
          onClick={() => online && nearby && onPickNearby(toDay, nearby)}
          className="w-full min-h-12 px-3.5 py-2 rounded-2xl bg-card shadow-[0_1px_3px_rgba(20,33,61,0.06)] dark:border dark:border-line flex items-center gap-2.5 text-left transition aria-disabled:bg-well aria-disabled:cursor-default"
        >
          <span className="w-8 h-8 rounded-xl bg-orbit-50 dark:bg-surface text-orbit-700 dark:text-orbit-300 flex items-center justify-center shrink-0">
            <Icon name="sparkles" className="w-4 h-4" strokeWidth={2.2} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block t-label font-semibold text-ink">{nearby ? `Pick places near ${nearby.title}` : "Pick places nearby"}</span>
            <span className="block t-caption text-muted">{online ? "Well-known places with photos, added to this day" : "Needs a connection. You can still add a stop below."}</span>
          </span>
        </button>
      )}
      <form id="stop-form" onSubmit={save} className="space-y-3">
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
                    className={cn("shrink-0 min-h-11 px-3.5 rounded-full border t-caption font-semibold whitespace-nowrap", toDay === n ? "bg-orbit-700 border-orbit-700 dark:bg-orbit-600 dark:border-orbit-600 text-white" : "bg-card border-line text-ink")}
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
              <button type="button" onClick={() => setTime(nudgeTime(time, -15))} aria-label="15 minutes earlier" className="w-11 shrink-0 rounded-xl border border-control bg-card t-caption font-semibold text-ink">
                −15
              </button>
              <input id="stop-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={cn(inputCls, timeCls, "min-w-0 text-center")} />
              <button type="button" onClick={() => setTime(nudgeTime(time, 15))} aria-label="15 minutes later" className="w-11 shrink-0 rounded-xl border border-control bg-card t-caption font-semibold text-ink">
                +15
              </button>
            </div>
            {!stop && typedTime === null && <p className="t-label text-muted mt-1">{suggested.why}</p>}
          </div>
        </div>

        <div ref={pinBox} className={cn("rounded-2xl border p-2.5 space-y-2 scroll-mt-4", checkPin ? "border-gold-400 bg-gold-50/50" : "border-line bg-card")}>
          {checkPin && (
            <p className="t-label font-semibold text-gold-800">The distance to this stop doesn&apos;t fit the times in the plan, so its pin is probably in the wrong place. Find it again or paste its coordinates.</p>
          )}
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
          {/* For a lodge, a trailhead or a camp the search doesn't know: put the pin there by hand */}
          <button type="button" onClick={() => setDropping(true)} className="w-full min-h-12 px-3 rounded-xl border border-control bg-card text-ink t-label font-semibold inline-flex items-center justify-center gap-1.5">
            <Icon name="map" className="w-4 h-4" strokeWidth={2} />
            {coords ? "Move the pin on the map" : "Place the pin on the map"}
          </button>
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
          <span>{more ? "Fewer details" : "More: stay, travel time, note, tickets"}</span>
          <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", more && "rotate-180")} strokeWidth={2.4} />
        </button>
        {(tags.trim() || closesAt) && <Chips chips={stopChips({ id: "", time, place, note: "", chips: textToChips(tags), closesAt: closesAt || null })} />}

        {more && (
          <>
        <div ref={timingBox} className="space-y-3 scroll-mt-4">
          <div>
            <span className={labelCls}>How long you stay, hours and minutes (optional)</span>
            <div className="grid grid-cols-2 gap-2">
              <input aria-label="Stay, hours" inputMode="numeric" value={stayH} onChange={(e) => setStayH(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="hours" className={inputCls} />
              <input aria-label="Stay, minutes" inputMode="numeric" value={stayM} onChange={(e) => setStayM(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="min" className={inputCls} />
            </div>
          </div>
          {!isLast && (
            <div>
              <span className={labelCls}>Travel to {nextStop ? `“${nextStop.place.slice(0, 28)}”` : "the next stop"} (optional)</span>
              <div className="grid grid-cols-3 gap-2">
                <input aria-label="Travel, hours" inputMode="numeric" value={legH} onChange={(e) => setLegH(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="hours" className={inputCls} />
                <input aria-label="Travel, minutes" inputMode="numeric" value={legM} onChange={(e) => setLegM(e.target.value.replace(/\D/g, "").slice(0, 2))} placeholder="min" className={inputCls} />
                <input aria-label={unit === "mi" ? "Miles" : "Kilometres"} inputMode="numeric" value={legKm} onChange={(e) => setLegKm(e.target.value.replace(/\D/g, ""))} placeholder={unitWord(unit)} className={inputCls} />
              </div>
              <p className="t-label text-muted mt-1">Your own time replaces Orbit&apos;s. Leave {unitWord(unit)} empty to keep the distance from the map.</p>
            </div>
          )}
          <SwitchRow id="stop-fixed" title="Fixed time" description="A booking, a train or a flight. A new order keeps this stop at its time." checked={fixed} onChange={setFixed} />
        </div>

        <div>
          <label className={labelCls} htmlFor="stop-closes">
            Closes at (optional)
          </label>
          <input id="stop-closes" type="time" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} className={cn(inputCls, timeCls)} />
        </div>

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

        {stop && (
          <button type="button" onClick={remove} className="w-full min-h-11 t-label font-semibold text-danger">
            Remove stop
          </button>
        )}
      </form>
    </Sheet>
    </>
  );
}

function DaySheet({ day, onClose }: { day: number; onClose: () => void }) {
  const { trip } = useTripData();
  const [title, setTitle] = useState(trip.days[day - 1]?.title ?? "");
  const [stay, setStay] = useState(trip.days[day - 1]?.stay ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    const days = trip.days.map((d, i) => (i === day - 1 ? editedDay(d, title.trim() || `Day ${day}`, stay.trim() || undefined) : d));
    await repo().updateTrip(trip.id, { days }, trip);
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

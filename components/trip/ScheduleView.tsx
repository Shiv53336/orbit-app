"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { delayOutcome, latestSafeExit, liveDelay, type Level } from "@/lib/cutoff";
import { dayDate, fmtCountdown, fmtDateRange, fmtDuration, fmtMinutes, fmtMonthDay, fmtTime, fmtWeekdayMonthDay, minutesOf, sortStops, stopStatuses, tripEndISO, tripPhase } from "@/lib/dates";
import { dayRoute, fmtDrive, fmtKm, mapsDirectionsUrl, mapsPlaceUrl, nearestKnownCoords, searchPlaces, type PlaceHit } from "@/lib/geo";
import { useNow, useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { deleteStop, linkDoc, patchStop, saveStop } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { chipToneFor, VAULT_STYLE } from "@/lib/theme";
import type { LatLng, Stop, StopChip, TripDoc } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { useTripPlace } from "@/lib/usePlacePhotos";
import { confirmAction } from "../ui/Confirm";
import { PlanArt } from "../ui/EmptyArt";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { DocSheet } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { PlacePicker } from "./PlacePicker";
import { dayStay, dayTitle, editedDay, keptEnglish, stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { Chips, FilterPill, stopChips } from "./parts";
import { useTripData } from "./TripContext";

/** Stops a day card shows before "Show more". */
const PREVIEW_STOPS = 3;
/** The title a new day gets ("Day 4 Highlights"): the DAY 4 chip already says it. */
const DEFAULT_TITLE = /^Day \d+ Highlights$/;

export function ScheduleView({ onMap, onImport }: { onMap: (day: number) => void; onImport: () => void }) {
  const { trip, docs } = useTripData();
  const [en] = usePlanEnglish(trip);
  const now = useNow();
  const [ui, setUI] = useTripUI(trip.id);
  const [stopEdit, setStopEdit] = useState<{ stop: Stop | null; day: number } | null>(null);
  const [dayEdit, setDayEdit] = useState<number | null>(null);
  const [cutoffDay, setCutoffDay] = useState<number | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [editDoc, setEditDoc] = useState<TripDoc | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // Places to see, picked from a list: around the town the trip is named after, and any other town found by name
  const online = useOnline();
  const empty = trip.days.every((d) => !d.stops.length);
  const [picking, setPicking] = useState(false);
  const place = useTripPlace(trip.name, online && (empty || picking));
  useEffect(() => {
    if (!ui.pickPlaces) return;
    setUI({ pickPlaces: false });
    setPicking(true);
  }, [ui.pickPlaces, setUI]);

  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;
  const total = trip.days.length;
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

  // Keep the picked pill in view; during the trip, open on today's card
  useEffect(() => {
    pills.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [only]);
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || !today || only !== null || today === 1) return;
    landed.current = true;
    setTimeout(() => list.current?.querySelector(`[data-day="${today}"]`)?.scrollIntoView({ block: "start" }), 50);
  }, [today, only]);

  function pickDay(n: number | null) {
    setUI({ day: n === null ? "all" : n });
    list.current?.closest("main")?.scrollTo({ top: 0 });
  }

  function toggle(dayNum: number) {
    const open = expanded.includes(dayNum);
    setExpanded(open ? expanded.filter((d) => d !== dayNum) : [...expanded, dayNum]);
    // Folding a long day back up: keep its card on screen instead of leaving you further down the list
    if (open) setTimeout(() => list.current?.querySelector(`[data-day="${dayNum}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
  }

  const cutoffStops = cutoffDay ? sortStops(trip.days[cutoffDay - 1]?.stops ?? []) : [];

  // No stops anywhere yet: one card that says how to fill the plan, instead of a column of empty days
  if (empty) {
    return (
      <>
        <PlanEmpty
          dates={`${total} ${total === 1 ? "day" : "days"} · ${fmtDateRange(trip.startDate, tripEndISO(trip))}`}
          placeName={place?.title}
          onPick={() => setPicking(true)}
          onImport={onImport}
          onAdd={() => setStopEdit({ stop: null, day: 1 })}
        />
        {picking && <PlacePicker trip={trip} place={place} onClose={() => setPicking(false)} />}
        {stopEdit && <StopSheet key={`new-${stopEdit.day}`} stop={null} day={stopEdit.day} onClose={() => setStopEdit(null)} />}
      </>
    );
  }

  return (
    <>
      <div className="sticky top-0 z-10 -mx-3.5 -mt-3.5 pt-3 pb-2 bg-warmbg">
        <div ref={pills} className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3.5 py-0.5" role="group" aria-label="Days">
          <FilterPill active={only === null} onClick={() => pickDay(null)}>
            All
          </FilterPill>
          {trip.days.map((d, i) => {
            const n = i + 1;
            return (
              <FilterPill key={n} active={only === n} onClick={() => pickDay(n)}>
                <span>
                  {n === today ? "Today" : `D${n}`} · {dayDate(trip, n).getDate()}
                </span>
                {d.stops.length > 0 && (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-gold-400 shrink-0" aria-hidden />
                    <span className="sr-only">, planned</span>
                  </>
                )}
              </FilterPill>
            );
          })}
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="min-h-9 px-3 rounded-full border border-dashed border-orbit-400 text-orbit-700 hover:bg-orbit-50 t-label font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition"
          >
            <Icon name="plus" className="w-3.5 h-3.5" strokeWidth={2.6} />
            Places
          </button>
        </div>
      </div>

      <div ref={list} className="space-y-3">
        {shown.map((dayNum) => {
          const data = trip.days[dayNum - 1];
          const stops = sortStops(data.stops);
          const route = dayRoute(stops);
          const exit = latestSafeExit(stops);
          const isToday = dayNum === today;
          const doneCount = stops.filter((s) => s.done).length;
          const hero = isToday ? stops.find((s) => s.id === heroId) : undefined;
          const forced = isToday || only !== null;
          const open = forced || expanded.includes(dayNum);
          // One hidden stop isn't worth a button: a day folds only when two or more would be hidden
          const visible = open || stops.length <= PREVIEW_STOPS + 1 ? stops : stops.slice(0, PREVIEW_STOPS);
          const hidden = stops.length - visible.length;
          const title = dayTitle(data, en);
          const summary = !stops.length
            ? "Nothing planned yet"
            : doneCount === stops.length
              ? `All ${stops.length} done`
              : isToday
                ? `${doneCount} of ${stops.length} done${hero ? ` · next ${fmtTime(hero.time)}` : ""}`
                : exit
                  ? `Leave by ${fmtMinutes(exit.minutes)} · ${stops.length} stops`
                  : `Starts ${fmtTime(stops[0].time)} · ${stops.length} stop${stops.length === 1 ? "" : "s"}`;
          return (
            <section key={dayNum} data-day={dayNum} aria-label={`Day ${dayNum}`} className={cn("bg-card rounded-2xl scroll-mt-16", isToday ? "border-[1.5px] border-orbit-700" : "border border-line")}>
              <div className="p-4 pb-3 flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn("px-2 py-0.5 rounded-md t-caption font-extrabold tracking-wide", stops.length ? "bg-orbit-600 text-white" : "bg-gold-50 text-gold-800")}>DAY {dayNum}</span>
                    <span className="t-label font-bold text-ink">{fmtWeekdayMonthDay(dayDate(trip, dayNum))}</span>
                    {isToday && <span className="px-2 py-0.5 rounded-md bg-gold-400 text-ongold t-caption font-extrabold">Today</span>}
                  </div>
                  {title && !DEFAULT_TITLE.test(title) && <p className="t-title font-extrabold text-ink mt-1.5">{title}</p>}
                  <p className="t-caption font-medium text-muted mt-0.5">{summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStopEdit({ stop: null, day: dayNum })}
                  aria-label={`Add a stop to Day ${dayNum}`}
                  className="min-h-10 px-3 rounded-full bg-orbit-50 hover:bg-orbit-600 text-orbit-700 hover:text-white t-label font-bold inline-flex items-center gap-1 shrink-0 transition"
                >
                  <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
                  Add
                </button>
              </div>

              {stops.length > 0 && (
                <div className="px-4 pb-4">
                  {exit && !(isToday && hero) && (
                    <button
                      type="button"
                      onClick={() => setCutoffDay(dayNum)}
                      className="w-full min-h-11 mb-3 py-2 px-3 rounded-xl bg-gold-50 border border-gold-200 flex items-center justify-between gap-2 text-left"
                    >
                      <span className="t-label font-bold text-gold-800 flex items-center gap-1.5">
                        <Icon name="timer" className="w-4 h-4 shrink-0" strokeWidth={2} />
                        Latest safe exit {fmtMinutes(exit.minutes)}
                      </span>
                      <span className="t-caption font-bold text-orbit-600">Running late?</span>
                    </button>
                  )}

                  {visible.map((stop, idx) => {
                    const leg = route.legs[idx];
                    const next = visible[idx + 1];
                    const linked = docsByStop.get(stop.id) ?? [];
                    const isHero = hero?.id === stop.id;
                    const live = isHero && isToday && nowIdx >= 0 && liveStops[nowIdx]?.id === stop.id;
                    const place = stopPlace(stop, en);
                    const chips = (
                      <>
                        <Chips chips={stopChips(stop)} className="mt-2" />
                        {linked.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-2">
                            {linked.map((d) => (
                              <button key={d.id} type="button" onClick={() => setViewDoc(d)} className="min-h-8 px-2.5 rounded-lg bg-orbit-50 text-orbit-600 t-caption font-bold max-w-full truncate inline-flex items-center gap-1">
                                <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-3.5 h-3.5 shrink-0" />
                                {d.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    );
                    return (
                      <div key={stop.id}>
                        <div className="flex items-stretch">
                          <span className={cn("w-[60px] shrink-0 pt-1 pr-1 t-caption font-bold leading-tight", isHero ? "text-ink" : "text-orbit-600")}>{fmtTime(stop.time)}</span>
                          <span className="w-6 shrink-0 flex flex-col items-center">
                            <button
                              type="button"
                              onClick={() => patchStop(trip, stop.id, { done: !stop.done })}
                              aria-label={stop.done ? `Mark ${place} not done` : `Mark ${place} done`}
                              aria-pressed={!!stop.done}
                              className="w-12 h-12 -m-3 shrink-0 flex items-center justify-center"
                            >
                              <span
                                className={cn(
                                  "w-6 h-6 rounded-full flex items-center justify-center transition",
                                  stop.done ? "bg-orbit-600 text-white animate-pop" : isHero ? "bg-gold-400 border-[3px] border-card ring-2 ring-gold-400" : "bg-card border-2 border-orbit-300",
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
                                  <span className="inline-flex items-center h-[22px] px-2 rounded-md bg-gold-400 text-ongold t-eyebrow">
                                    {live ? "Happening now" : `Next · ${fmtCountdown(nowMin, minutesOf(stop.time))}`}
                                  </span>
                                  <button type="button" onClick={() => setStopEdit({ stop, day: dayNum })} className="block w-full text-left mt-2">
                                    <span className="block t-title font-extrabold text-ink">{place}</span>
                                    {(stop.note || stop.closesAt) && (
                                      <span className="block t-label font-medium text-muted mt-0.5">
                                        {[stopNote(stop, en), stop.closesAt ? `Closes ${fmtTime(stop.closesAt)}` : ""].filter(Boolean).join(" · ")}
                                      </span>
                                    )}
                                  </button>
                                  {chips}
                                </div>
                                <a href={mapsPlaceUrl(stop)} target="_blank" rel="noopener noreferrer" className="w-full min-h-12 rounded-xl bg-orbit-600 text-white t-body font-extrabold flex items-center justify-center gap-2">
                                  <Icon name="navigate" className="w-[18px] h-[18px]" strokeWidth={2.2} />
                                  Navigate
                                </a>
                                <button type="button" onClick={() => setCutoffDay(dayNum)} className="w-full min-h-11 t-label font-bold text-orbit-600 flex items-center justify-center gap-2">
                                  <Icon name="timer" className="w-4 h-4" strokeWidth={2.2} />
                                  Running late?
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-start gap-2">
                                <div className="flex-1 min-w-0">
                                  <button type="button" onClick={() => setStopEdit({ stop, day: dayNum })} className="block w-full text-left pt-0.5">
                                    <span className={cn("block t-body font-extrabold", stop.done ? "text-muted" : "text-ink")}>{place}</span>
                                    {stop.note && <span className="block t-label font-medium text-muted mt-0.5">{stopNote(stop, en)}</span>}
                                  </button>
                                  {chips}
                                </div>
                                <a
                                  href={mapsPlaceUrl(stop)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Navigate to ${place}`}
                                  className="w-10 h-10 -mt-1.5 -mr-1 rounded-full bg-gold-50 text-gold-800 hover:bg-gold-400 hover:text-ongold flex items-center justify-center shrink-0 transition"
                                >
                                  <Icon name="navigate" className="w-4 h-4" strokeWidth={2.2} />
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                        {next && (
                          <div className={cn("flex items-stretch", leg && leg.km < 1 && "h-3")}>
                            <span className="w-[60px] shrink-0" />
                            <span className="w-6 shrink-0 flex justify-center">
                              <span className="w-0.5 bg-line" />
                            </span>
                            {/* Next stop at the same place (temple parking → darshan): no "0 km · 1m" row */}
                            {!(leg && leg.km < 1) && (
                              <a href={mapsDirectionsUrl(stop, next)} target="_blank" rel="noopener noreferrer" className="pl-4 py-2 t-caption font-medium text-muted min-h-8 inline-flex items-center gap-1">
                                {leg ? `${leg.estimated ? "≈ " : ""}${fmtKm(leg.km)} · ${fmtDrive(leg.minutes)}` : "Directions"}
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {(hidden > 0 || (!forced && open && stops.length > PREVIEW_STOPS + 1)) && (
                    <button
                      type="button"
                      onClick={() => toggle(dayNum)}
                      aria-expanded={open}
                      className="mt-2 w-full min-h-11 rounded-xl bg-warmbg border border-line t-label font-bold text-orbit-700 flex items-center justify-center gap-1.5"
                    >
                      {hidden > 0 ? `Show ${hidden} more ${hidden === 1 ? "stop" : "stops"}` : "Show less"}
                      <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", !hidden && "rotate-180")} strokeWidth={2.4} />
                    </button>
                  )}

                  <div className="mt-3 pt-3 border-t border-line flex items-center gap-2">
                    <button type="button" onClick={() => setDayEdit(dayNum)} className="flex-1 min-w-0 min-h-11 text-left t-label font-medium text-muted flex items-center gap-2">
                      <Icon name="bed" className="w-4 h-4 shrink-0" strokeWidth={1.9} />
                      <span className="truncate">
                        Night stay: <span className="font-bold text-ink">{dayStay(data, en) || "Not set"}</span>
                      </span>
                    </button>
                    {route.known && <span className="t-caption font-medium text-muted shrink-0">{route.estimated ? "≈ " : ""}{fmtKm(route.km)}</span>}
                    <button type="button" onClick={() => onMap(dayNum)} className="min-h-11 px-4 rounded-full border border-line bg-card text-ink t-label font-extrabold flex items-center gap-2 shrink-0">
                      <Icon name="map" className="w-4 h-4" strokeWidth={2} />
                      Map
                    </button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {picking && <PlacePicker trip={trip} place={place} onClose={() => setPicking(false)} />}
      {stopEdit && <StopSheet key={stopEdit.stop ? stopEdit.stop.id : `new-${stopEdit.day}`} stop={stopEdit.stop} day={stopEdit.day} onClose={() => setStopEdit(null)} />}
      {dayEdit !== null && <DaySheet day={dayEdit} onClose={() => setDayEdit(null)} />}
      {cutoffDay !== null && (
        <CutoffSheet day={cutoffDay} stops={cutoffStops} liveLate={cutoffDay === today ? liveDelay(cutoffStops, nowMin) : 0} onClose={() => setCutoffDay(null)} />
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
function PlanEmpty({ dates, placeName, onPick, onImport, onAdd }: { dates: string; placeName?: string; onPick: () => void; onImport: () => void; onAdd: () => void }) {
  return (
    <div className="bg-card rounded-[26px] border border-line shadow-xs px-5 pt-5 pb-5 text-center">
      <PlanArt />
      <span className="mt-2 inline-flex px-3 py-1 rounded-full bg-gold-50 text-gold-800 t-caption font-bold">{dates}</span>
      <h2 className="mt-3 text-xl leading-tight font-extrabold tracking-tight text-ink">Map out your journey</h2>
      <p className="t-body font-medium text-muted mt-1.5 mx-auto max-w-[290px] leading-relaxed">
        {placeName ? `Pick places to see in ${placeName} and the other towns on your route` : "Pick places to see from a list"}, import your travel agent&apos;s PDF or WhatsApp plan, or add your first stop yourself.
      </p>
      <div className="mt-5 flex flex-col gap-2.5">
        <button type="button" onClick={onPick} className="min-h-12 px-4 rounded-full bg-orbit-600 hover:bg-orbit-700 active:scale-[0.98] text-white t-body font-extrabold shadow-sm shadow-orbit-600/20 transition inline-flex items-center justify-center gap-2">
          <Icon name="pin" className="w-4 h-4" />
          {placeName ? `Pick places in ${placeName}` : "Pick places to see"}
        </button>
        <button
          type="button"
          onClick={onImport}
          className={cn(
            "min-h-12 px-4 rounded-full active:scale-[0.98] t-body transition inline-flex items-center justify-center gap-2",
            "bg-warmbg border border-line hover:border-orbit-400 text-ink font-bold",
          )}
        >
          <Icon name="file" className="w-4 h-4" />
          Import a PDF or WhatsApp plan
        </button>
        <button type="button" onClick={onAdd} className="min-h-12 px-4 rounded-full bg-warmbg border border-line hover:border-orbit-400 text-ink t-body font-bold transition inline-flex items-center justify-center gap-1.5">
          <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
          Add a Day 1 stop
        </button>
      </div>
    </div>
  );
}

// ---------------- cutoff guard ----------------

const LEVEL_STYLE: Record<Level, string> = {
  green: "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-950 dark:text-emerald-200",
  amber: "bg-gold-50 dark:bg-amber-500/15 border-gold-200 dark:border-amber-500/30 text-gold-800 dark:text-amber-200",
  red: "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-950 dark:text-rose-200",
};

function CutoffSheet({ day, stops, liveLate, onClose }: { day: number; stops: Stop[]; liveLate: number; onClose: () => void }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const options = [
    ...(liveLate > 0 ? [{ key: liveLate, label: `Now +${fmtDuration(liveLate)}` }] : []),
    { key: 30, label: "+30m" },
    { key: 60, label: "+60m" },
    { key: 90, label: "+90m" },
  ];
  const [delay, setDelay] = useState(options[0].key);
  const out = delayOutcome(stops, delay, day < trip.days.length ? day + 1 : null);
  const stay = trip.days[day - 1] ? dayStay(trip.days[day - 1], en) : "";

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block t-eyebrow text-gold-800">Cutoff guard</span>
          <span className="block">Day {day}: Running Late?</span>
        </span>
      }
    >
      <p className="text-xs text-muted -mt-2">Shifts the rest of the day by the delay and checks every gate, darshan slot and ferry closing time.</p>
      <div className={cn("grid gap-2", options.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            onClick={() => setDelay(o.key)}
            aria-pressed={delay === o.key}
            className={cn("py-2 rounded-xl text-xs font-extrabold border transition", delay === o.key ? "bg-ink text-warmbg border-ink shadow-xs" : "bg-well text-ink border-line")}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className={cn("rounded-2xl p-4 border space-y-2", LEVEL_STYLE[out.level])}>
        <h4 className="text-sm font-extrabold">{out.title}</h4>
        <p className="text-xs leading-relaxed opacity-90">{out.detail}</p>
        {out.checks.length > 0 && (
          <ul className="pt-2 border-t border-current/15 space-y-1">
            {out.checks.map((c) => (
              <li key={c.stop.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold truncate">{stopPlace(c.stop, en)}</span>
                <span className="font-bold shrink-0 tabular-nums">
                  ~{fmtMinutes(c.eta)} / closes {fmtMinutes(c.closes)} · {c.buffer < 0 ? "missed" : c.buffer < 30 ? "tight" : "OK"}
                </span>
              </li>
            ))}
          </ul>
        )}
        {out.last && (
          <p className="text-xs font-bold pt-2 border-t border-current/15 flex items-center gap-1.5">
            <Icon name="bed" className="w-4 h-4" strokeWidth={1.9} />
            {stay ? `Reach ${stay}` : `Last stop`} ~{fmtMinutes(out.last.eta)}
          </p>
        )}
      </div>
      {stops.every((s) => !s.closesAt) && <p className="text-xs text-muted">Tip: add a “Closes at” time to temple, gate and ferry stops to get real cutoff warnings.</p>}
    </Sheet>
  );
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

function StopSheet({ stop, day, onClose }: { stop: Stop | null; day: number; onClose: () => void }) {
  const { trip, docs, photos, expenses, bookings } = useTripData();
  const online = useOnline();
  const [time, setTime] = useState(stop?.time ?? "10:00");
  const [toDay, setToDay] = useState(day);
  const [place, setPlace] = useState(stop?.place ?? "");
  const [note, setNote] = useState(stop?.note ?? "");
  const [tags, setTags] = useState(chipsToText(stop?.chips));
  const [closesAt, setClosesAt] = useState(stop?.closesAt ?? "");
  const [coords, setCoords] = useState<LatLng | null>(stop?.coords ?? null);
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
    const ok = await confirmAction({ title: "Remove this stop?", message: `“${stop.place}” will be removed from Day ${day}. Linked tickets and photos stay in the trip.`, confirmLabel: "Remove", danger: true });
    if (!ok) return;
    await deleteStop(trip, stop.id, { docs, photos, expenses, bookings });
    toast("Stop removed");
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={stop ? "Edit stop" : `Add a stop to Day ${toDay}`}>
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
                    className={cn("shrink-0 min-h-11 px-3.5 rounded-full border t-label font-bold whitespace-nowrap", toDay === n ? "bg-orbit-600 border-orbit-600 text-white" : "bg-card border-line text-ink")}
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
          <input id="stop-place" required maxLength={90} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g., Filter coffee halt" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 items-end gap-2.5">
          <div className="min-w-0">
            <label className={labelCls} htmlFor="stop-time">
              Time
            </label>
            <input id="stop-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={cn(inputCls, timeCls)} />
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
            <span className="text-xs font-semibold text-muted inline-flex items-center gap-1.5">
              <Icon name="pin" className="w-4 h-4" strokeWidth={1.9} />
              Map location
            </span>
            {coords ? (
              <span className="flex items-center gap-2 min-w-0">
                <a href={mapsPlaceUrl({ place, coords })} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-orbit-600 truncate">
                  {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                </a>
                <button type="button" onClick={() => setCoords(null)} className="text-xs font-bold text-rose-600 shrink-0">
                  Clear
                </button>
              </span>
            ) : (
              <span className="text-xs text-muted">Not on the map yet</span>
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
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-well border border-line text-base md:text-xs focus:outline-none focus:border-orbit-500"
            />
            <button type="button" onClick={find} disabled={searching || !(query || place).trim()} className="min-h-11 px-4 rounded-xl bg-orbit-600 hover:bg-orbit-700 disabled:opacity-40 text-white t-label font-bold shrink-0">
              {searching ? "…" : "Find"}
            </button>
          </div>
          {searchErr && <p className="text-xs font-semibold text-gold-800">{searchErr}</p>}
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
                  <span className="block text-xs font-bold text-ink truncate">{h.label}</span>
                  <span className="block text-xs text-muted truncate">{h.detail}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="w-full min-h-11 flex items-center justify-between gap-2 t-label font-bold text-orbit-700">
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
          <input id="stop-tags" maxLength={160} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="₹300 ticket, Dress code" className={inputCls} />
        </div>

        <div>
          <label className={labelCls} htmlFor="stop-note">
            Note (optional)
          </label>
          <input id="stop-note" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g., Carry dhoti for the inner sanctum" className={inputCls} />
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
            <div key={d.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-orbit-50 text-xs">
              <span className="font-bold text-orbit-800 truncate">
                <Icon name="ticket" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                {d.title}
              </span>
              <button type="button" onClick={() => linkDoc(trip, d, null)} className="text-xs font-bold text-muted hover:text-rose-600 shrink-0">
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
            !linked.length && <p className="text-xs text-muted">Add tickets in the Vault, then link them here.</p>
          )}
        </div>

          </>
        )}

        <button type="submit" disabled={!place.trim()} className={primaryBtn}>
          {stop ? "Save stop" : "Add to the day"}
        </button>
        {stop && (
          <button type="button" onClick={remove} className="w-full py-2 text-xs font-bold text-rose-600">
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
          <input id="day-title" autoFocus maxLength={70} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Hyderabad → Srisailam → Mahanandi" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="day-stay">
            Night stay
          </label>
          <input id="day-stay" maxLength={50} value={stay} onChange={(e) => setStay(e.target.value)} placeholder="e.g., Mahanandi" className={inputCls} />
        </div>
        <button type="submit" className={primaryBtn}>
          Save
        </button>
      </form>
    </Sheet>
  );
}

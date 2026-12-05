"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { delayOutcome, latestSafeExit, liveDelay, type Level } from "@/lib/cutoff";
import { dayDate, fmtCountdown, fmtDuration, fmtMinutes, fmtMonthDay, fmtTime, minutesOf, sortStops, stopStatuses, tripPhase } from "@/lib/dates";
import { dayRoute, fmtDrive, fmtKm, mapsDirectionsUrl, mapsPlaceUrl, nearestKnownCoords, searchPlaces, type PlaceHit } from "@/lib/geo";
import { useNow, useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { deleteStop, linkDoc, patchStop, saveStop } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { chipToneFor, VAULT_STYLE } from "@/lib/theme";
import type { LatLng, Stop, StopChip, TripDoc } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { DocSheet } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { Chips, DayBadge, stopChips } from "./parts";
import { useTripData } from "./TripContext";

export function ScheduleView() {
  const { trip, docs } = useTripData();
  const now = useNow();
  const [ui, setUI] = useTripUI(trip.id);
  const [stopEdit, setStopEdit] = useState<{ stop: Stop | null; day: number } | null>(null);
  const [dayEdit, setDayEdit] = useState<number | null>(null);
  const [cutoffDay, setCutoffDay] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [editDoc, setEditDoc] = useState<TripDoc | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;
  const selected: number | "all" =
    ui.day === "all" || ui.day === null
      ? "all"
      : Math.min(trip.days.length, Math.max(1, ui.day));

  const docsByStop = useMemo(() => {
    const m = new Map<string, TripDoc[]>();
    for (const d of docs) if (d.stopId) m.set(d.stopId, [...(m.get(d.stopId) ?? []), d]);
    return m;
  }, [docs]);

  const nowMin = now.getHours() * 60 + now.getMinutes();

  // Live "Up Next" card data when today is active
  const liveDayNum = today ?? null;
  const liveStops = useMemo(
    () => (liveDayNum ? sortStops(trip.days[liveDayNum - 1]?.stops ?? []) : []),
    [trip.days, liveDayNum],
  );
  const liveStatuses = useMemo(
    () => (liveDayNum ? stopStatuses(trip, liveDayNum, { ...trip.days[liveDayNum - 1], stops: liveStops }, now) : []),
    [trip, liveDayNum, liveStops, now],
  );
  const liveNowIdx = liveDayNum ? liveStatuses.indexOf("now") : -1;
  const liveNextIdx = liveDayNum ? liveStops.findIndex((s, i) => !s.done && liveStatuses[i] === "upcoming") : -1;
  const heroIdx = liveNowIdx >= 0 ? liveNowIdx : liveNextIdx;
  const heroStop = heroIdx >= 0 ? liveStops[heroIdx] : undefined;
  const heroDocs = heroStop ? docsByStop.get(heroStop.id) ?? [] : [];

  useEffect(() => {
    const c = strip.current;
    const el = c?.querySelector<HTMLElement>('[data-active="true"]');
    if (c && el) c.scrollTo({ left: el.offsetLeft - c.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [selected]);

  const visibleDays =
    selected === "all"
      ? trip.days.map((d, i) => ({ dayNum: i + 1, data: d }))
      : [{ dayNum: selected, data: trip.days[selected - 1] }];

  const cutoffStops = cutoffDay ? sortStops(trip.days[cutoffDay - 1]?.stops ?? []) : [];

  return (
    <>
      <div ref={strip} className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-3.5 px-3.5">
        <button
          type="button"
          data-active={selected === "all"}
          onClick={() => setUI({ day: "all" })}
          className={cn(
            "relative shrink-0 px-3.5 py-2 rounded-2xl border text-center min-w-[74px] transition",
            selected === "all" ? "bg-ink text-warmbg border-ink shadow-sm" : "bg-card text-ink border-line hover:border-orbit-400",
          )}
        >
          <span className={cn("block t-caption font-medium", selected === "all" ? "text-warmbg/75" : "text-muted")}>
            {trip.days.length} day{trip.days.length === 1 ? "" : "s"}
          </span>
          <span className="block t-label">All days</span>
        </button>

        {trip.days.map((_, i) => {
          const n = i + 1;
          const active = n === selected;
          return (
            <button
              key={n}
              type="button"
              data-active={active}
              onClick={() => setUI({ day: n })}
              className={cn(
                "relative shrink-0 px-3 py-2 rounded-2xl border text-center min-w-[66px] transition",
                active ? "bg-ink text-warmbg border-ink shadow-sm" : "bg-card text-ink border-line hover:border-orbit-400",
              )}
            >
              <span className={cn("block t-caption font-medium", active ? "text-warmbg/75" : "text-muted")}>{fmtMonthDay(dayDate(trip, n))}</span>
              <span className="block t-label">Day {n}</span>
              {n === today && <span className={cn("absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full", active ? "bg-card" : "bg-terracotta-600")} aria-label="Today" />}
            </button>
          );
        })}
      </div>

      {liveDayNum && (selected === "all" || selected === liveDayNum) && heroStop && (
        <section className="rounded-3xl p-4 text-white shadow-md bg-hero space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-white t-caption font-bold">
                <span className={cn("w-2 h-2 rounded-full", liveNowIdx >= 0 ? "bg-emerald-400 animate-pulse" : "bg-amber-400")} />
                {liveNowIdx >= 0
                  ? `Day ${liveDayNum} · Happening now`
                  : `Day ${liveDayNum} · Up next ${fmtCountdown(nowMin, minutesOf(heroStop.time))}`}
              </span>
              <h2 className="t-title font-extrabold text-white mt-2 line-clamp-2">{heroStop.place}</h2>
              <p className="t-label font-medium text-hero-muted truncate mt-0.5">
                {fmtTime(heroStop.time)}
                {heroStop.closesAt ? ` · Closes ${fmtTime(heroStop.closesAt)}` : ""}
                {heroStop.note ? ` · ${heroStop.note}` : ""}
              </p>
            </div>
            {heroDocs[0] && (
              <button
                type="button"
                onClick={() => setViewDoc(heroDocs[0])}
                className="shrink-0 min-h-11 px-3.5 rounded-xl bg-white text-hero t-label font-bold shadow-xs hover:bg-white/90 transition inline-flex items-center gap-1.5"
              >
                <Icon name="ticket" className="w-4 h-4" strokeWidth={1.9} />
                Ticket
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <a
              href={mapsPlaceUrl(heroStop)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-11 px-3 rounded-xl bg-white text-hero hover:bg-white/90 t-label font-bold transition inline-flex items-center justify-center gap-1.5"
            >
              <Icon name="navigate" className="w-4 h-4" strokeWidth={2} />
              Navigate
            </a>
            <button
              type="button"
              onClick={() => setCutoffDay(liveDayNum)}
              className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white t-label font-bold transition inline-flex items-center justify-center gap-1.5"
            >
              <Icon name="timer" className="w-4 h-4" strokeWidth={2} />
              Running late?
            </button>
          </div>
        </section>
      )}

      <div className="space-y-5">
        {visibleDays.map(({ dayNum, data }) => {
          const stops = sortStops(data.stops);
          const route = dayRoute(stops);
          const statuses = stopStatuses(trip, dayNum, { ...data, stops }, now);
          const exit = latestSafeExit(stops);
          const isToday = dayNum === today;
          const dayNowIdx = isToday ? statuses.indexOf("now") : -1;
          const doneCount = stops.filter((s) => s.done).length;
          const isCollapsed = selected === "all" && !!collapsed[dayNum];

          return (
            <section key={dayNum} className="space-y-2.5">
              <div className={cn("bg-card rounded-3xl p-4 border shadow-xs space-y-2.5", isToday ? "border-orbit-500" : "border-line")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <DayBadge day={dayNum}>
                        Day {dayNum} · {fmtMonthDay(dayDate(trip, dayNum))}
                      </DayBadge>
                      {route.known && (
                        <span className="t-label font-medium text-muted">
                          {route.estimated ? "≈" : ""}
                          {fmtKm(route.km)} · {fmtDrive(route.minutes)}
                        </span>
                      )}
                      {isToday && <span className="t-caption px-2 py-0.5 rounded-full bg-orbit-50 text-orbit-700">Today</span>}
                    </div>
                    <button type="button" onClick={() => setDayEdit(dayNum)} className="flex items-center gap-1.5 mt-1.5 text-left group">
                      <h2 className="t-title text-ink group-hover:text-orbit-700">{data.title}</h2>
                      <Icon name="pencil" className="w-3.5 h-3.5 text-muted shrink-0" />
                    </button>
                    <p className="t-label font-medium text-muted mt-0.5 flex items-center gap-1.5">
                      <Icon name="bed" className="w-4 h-4 shrink-0" strokeWidth={1.9} />
                      <span>
                        Night stay: <span className="font-semibold text-ink">{data.stay || "Not set"}</span>
                      </span>
                    </p>
                  </div>

                  {selected === "all" && (
                    <button
                      type="button"
                      onClick={() => setCollapsed((c) => ({ ...c, [dayNum]: !c[dayNum] }))}
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? `Expand Day ${dayNum}` : `Collapse Day ${dayNum}`}
                      className="shrink-0 min-h-10 px-3 rounded-xl bg-well text-ink t-label flex items-center gap-1 transition"
                    >
                      <span>
                        {doneCount}/{stops.length}
                      </span>
                      <Icon name="chevronDown" className={cn("w-3.5 h-3.5 transition-transform", isCollapsed && "-rotate-90")} strokeWidth={2.4} />
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  <button
                    type="button"
                    onClick={() => setCutoffDay(dayNum)}
                    className="w-full min-h-11 py-2 px-3 rounded-2xl bg-terracotta-50 hover:bg-terracotta-100 border border-terracotta-200 flex items-center justify-between gap-2 transition text-left"
                  >
                    <span className="t-label font-medium text-terracotta-700 flex items-center gap-1.5">
                      <Icon name={stops.length && stops.every((s) => s.done) && !exit ? "check" : "timer"} className="w-4 h-4 shrink-0" strokeWidth={2} />
                      {exit ? (
                        <span>
                          Latest safe exit: <strong className="font-bold">{fmtMinutes(exit.minutes)}</strong>
                        </span>
                      ) : stops.length && stops.every((s) => s.done) ? (
                        "Day complete — every stop ticked off"
                      ) : (
                        "No timed cutoffs on this day"
                      )}
                    </span>
                    {/* Today's hero card already has Running late — one button per screen */}
                    {!(isToday && heroStop) && <span className="px-2.5 py-1 rounded-lg bg-terracotta-600 text-white t-caption shrink-0">Running late?</span>}
                  </button>
                )}
              </div>

              {!isCollapsed && (
                <>
                  {stops.length === 0 ? (
                    <div className="text-center py-6 t-label font-medium text-muted bg-card rounded-2xl border border-dashed border-line">
                      No stops on Day {dayNum} yet.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {stops.map((stop, idx) => {
                        const leg = route.legs[idx];
                        const next = stops[idx + 1];
                        const linked = docsByStop.get(stop.id) ?? [];
                        const live = isToday && idx === dayNowIdx && !stop.done;
                        return (
                          <div key={stop.id} className="flex gap-2.5">
                            {/* Timeline Rail */}
                            <div className="w-14 flex flex-col items-center shrink-0 pt-2">
                              <span className={cn("t-caption text-center leading-tight", live ? "text-orbit-700 font-bold" : "text-muted")}>
                                {fmtTime(stop.time)}
                              </span>
                              <button
                                type="button"
                                onClick={() => patchStop(trip, stop.id, { done: !stop.done })}
                                aria-label={stop.done ? `Mark ${stop.place} not done` : `Mark ${stop.place} done`}
                                aria-pressed={!!stop.done}
                                className="w-11 h-11 flex items-center justify-center shrink-0 group"
                              >
                                <span
                                  className={cn(
                                    "w-7 h-7 rounded-full border-2 flex items-center justify-center t-caption transition",
                                    stop.done
                                      ? "bg-orbit-600 border-orbit-600 text-white"
                                      : live
                                        ? "bg-card border-orbit-600 text-orbit-700"
                                        : "bg-card border-line text-muted group-hover:border-orbit-500",
                                  )}
                                >
                                  {stop.done ? <Icon name="check" className="w-4 h-4" strokeWidth={3} /> : idx + 1}
                                </span>
                              </button>
                              {next && <div className="w-0.5 flex-1 min-h-6 bg-line my-1 rounded-full" />}
                            </div>

                            {/* Stop Card + Drive Leg */}
                            <div className="flex-1 min-w-0 pb-2">
                              <div
                                className={cn(
                                  "bg-card rounded-2xl p-3.5 border shadow-xs flex items-start gap-2.5 transition",
                                  stop.done ? "opacity-65 border-line" : live ? "border-orbit-500 ring-2 ring-orbit-500/15" : "border-line",
                                )}
                              >
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {live && <span className="t-caption px-2 py-0.5 rounded-full bg-orbit-600 text-white">NOW</span>}
                                    <h3 className={cn("t-body font-semibold text-ink leading-snug", stop.done && "line-through decoration-stone-400")}>
                                      {stop.place}
                                    </h3>
                                  </div>
                                  {stop.note && <p className="t-label font-medium text-muted mt-0.5">{stop.note}</p>}
                                  <Chips chips={stopChips(stop)} className="mt-2" />
                                  {linked.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mt-2">
                                      {linked.map((d) => (
                                        <button
                                          key={d.id}
                                          type="button"
                                          onClick={() => setViewDoc(d)}
                                          className="px-2.5 py-1 rounded-lg bg-orbit-50 hover:bg-orbit-100 text-orbit-800 border border-orbit-200 t-caption max-w-full truncate transition"
                                        >
                                          <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                                          {d.title}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setStopEdit({ stop, day: dayNum })}
                                  aria-label={`Edit ${stop.place}`}
                                  className="w-10 h-10 -mr-2 -mt-2 rounded-xl text-muted hover:text-orbit-700 hover:bg-orbit-50 shrink-0 flex items-center justify-center"
                                >
                                  <Icon name="pencil" className="w-4 h-4" strokeWidth={1.9} />
                                </button>
                              </div>

                              {next && (
                                <a
                                  href={mapsDirectionsUrl(stop, next)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-11 inline-flex items-center gap-1.5 ml-1 t-label font-medium text-muted hover:text-orbit-700 transition"
                                >
                                  <Icon name="car" className="w-4 h-4" strokeWidth={1.9} />
                                  {leg && (
                                    <span>
                                      {leg.estimated ? "≈" : ""}
                                      {fmtKm(leg.km)} · {fmtDrive(leg.minutes)} ·
                                    </span>
                                  )}
                                  <span className="font-semibold text-orbit-700 inline-flex items-center gap-0.5">
                                    Directions
                                    <Icon name="external" className="w-3.5 h-3.5" />
                                  </span>
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setStopEdit({ stop: null, day: dayNum })}
                    className="w-full min-h-11 rounded-2xl bg-orbit-50 hover:bg-orbit-100 border border-dashed border-orbit-300 text-orbit-700 t-label font-bold transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="plus" className="w-4 h-4" strokeWidth={2.5} />
                    {selected === "all" ? `Add a stop to Day ${dayNum}` : "Add a stop"}
                  </button>
                </>
              )}
            </section>
          );
        })}
      </div>

      {stopEdit && (
        <StopSheet
          key={stopEdit.stop ? stopEdit.stop.id : `new-${stopEdit.day}`}
          stop={stopEdit.stop}
          day={stopEdit.day}
          onClose={() => setStopEdit(null)}
        />
      )}
      {dayEdit !== null && <DaySheet day={dayEdit} onClose={() => setDayEdit(null)} />}
      {cutoffDay !== null && (
        <CutoffSheet
          day={cutoffDay}
          stops={cutoffStops}
          liveLate={cutoffDay === today ? liveDelay(cutoffStops, nowMin) : 0}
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

// ---------------- cutoff guard ----------------

const LEVEL_STYLE: Record<Level, string> = {
  green: "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-950 dark:text-emerald-200",
  amber: "bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200",
  red: "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-950 dark:text-rose-200",
};

function CutoffSheet({ day, stops, liveLate, onClose }: { day: number; stops: Stop[]; liveLate: number; onClose: () => void }) {
  const { trip } = useTripData();
  const options = [
    ...(liveLate > 0 ? [{ key: liveLate, label: `Now +${fmtDuration(liveLate)}` }] : []),
    { key: 30, label: "+30m" },
    { key: 60, label: "+60m" },
    { key: 90, label: "+90m" },
  ];
  const [delay, setDelay] = useState(options[0].key);
  const out = delayOutcome(stops, delay, day < trip.days.length ? day + 1 : null);
  const stay = trip.days[day - 1]?.stay;

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block t-eyebrow text-amber-600">Cutoff guard</span>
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
                <span className="font-semibold truncate">{c.stop.place}</span>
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

function StopSheet({ stop, day, onClose }: { stop: Stop | null; day: number; onClose: () => void }) {
  const { trip, docs, photos, expenses, bookings, polls } = useTripData();
  const online = useOnline();
  const [time, setTime] = useState(stop?.time ?? "10:00");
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
    const order = sortStops([...trip.days[day - 1].stops.filter((s) => s.id !== id), { id, time, place: "", note: "" }]);
    const following = order[order.findIndex((s) => s.id === id) + 1];
    const next: Stop = {
      id,
      time,
      place: place.trim(),
      note: note.trim(),
      chips: textToChips(tags),
      closesAt: closesAt || null,
      done: stop?.done ?? false,
      coords,
      legOverride: legKm && km >= 0 && minutes > 0 && following ? { km: Math.round(km), minutes, toStopId: following.id } : null,
    };
    await saveStop(trip, day, next);
    if (attach) {
      const d = docs.find((x) => x.id === attach);
      if (d) await repo().update(trip.id, "docs", d.id, { stopId: next.id, day });
    }
    toast(stop ? "Stop updated" : `Added “${next.place}” to Day ${day}`);
    onClose();
  }

  async function remove() {
    if (!stop) return;
    const ok = await confirmAction({ title: "Remove this stop?", message: `“${stop.place}” will be removed from Day ${day}. Linked tickets and photos stay in the orbit.`, confirmLabel: "Remove", danger: true });
    if (!ok) return;
    await deleteStop(trip, stop.id, { docs, photos, expenses, bookings, polls });
    toast("Stop removed");
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={stop ? "Edit stop" : `Add a stop to Day ${day}`}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-[128px_1fr] gap-2.5">
          <div>
            <label className={labelCls} htmlFor="stop-time">
              Time
            </label>
            <input id="stop-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="stop-place">
              Stop name
            </label>
            <input id="stop-place" required maxLength={90} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g., Filter Coffee Halt" className={inputCls} />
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
              placeholder={place ? `Search “${place.slice(0, 24)}” or paste lat, lng` : "Search a place or paste lat, lng"}
              aria-label="Find on map"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-well border border-line text-base md:text-xs focus:outline-none focus:border-orbit-500"
            />
            <button type="button" onClick={find} disabled={searching || !(query || place).trim()} className="min-h-11 px-4 rounded-xl bg-orbit-600 hover:bg-orbit-700 disabled:opacity-40 text-white t-label font-bold shrink-0">
              {searching ? "…" : "Find"}
            </button>
          </div>
          {searchErr && <p className="text-xs font-semibold text-amber-700">{searchErr}</p>}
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

        <div className="grid grid-cols-[1fr_136px] gap-2.5">
          <div>
            <label className={labelCls} htmlFor="stop-tags">
              Rule tags (comma separated)
            </label>
            <input id="stop-tags" maxLength={160} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="🎟️ ₹300 Ticket, 👔 Dress Code" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="stop-closes">
              Closes at
            </label>
            <input id="stop-closes" type="time" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} className={inputCls} />
          </div>
        </div>
        {(tags.trim() || closesAt) && <Chips chips={stopChips({ id: "", time, place, note: "", chips: textToChips(tags), closesAt: closesAt || null })} />}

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
    const days = trip.days.map((d, i) => (i === day - 1 ? { ...d, title: title.trim() || `Day ${day}`, stay: stay.trim() || undefined } : d));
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

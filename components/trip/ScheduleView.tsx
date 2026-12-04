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
  const [stopEdit, setStopEdit] = useState<Stop | "new" | null>(null);
  const [dayEdit, setDayEdit] = useState(false);
  const [cutoff, setCutoff] = useState(false);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [editDoc, setEditDoc] = useState<TripDoc | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;
  const day = Math.min(trip.days.length, Math.max(1, ui.day ?? today ?? 1));
  const dayData = trip.days[day - 1];
  const stops = useMemo(() => sortStops(dayData.stops), [dayData.stops]);
  const route = dayRoute(stops);
  const statuses = stopStatuses(trip, day, { ...dayData, stops }, now);
  const exit = latestSafeExit(stops);
  const docsByStop = useMemo(() => {
    const m = new Map<string, TripDoc[]>();
    for (const d of docs) if (d.stopId) m.set(d.stopId, [...(m.get(d.stopId) ?? []), d]);
    return m;
  }, [docs]);

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const isToday = day === today;
  const nextIdx = isToday ? stops.findIndex((s, i) => !s.done && statuses[i] === "upcoming") : -1;
  const nowIdx = isToday ? statuses.indexOf("now") : -1;

  useEffect(() => {
    const c = strip.current;
    const el = c?.querySelector<HTMLElement>('[data-active="true"]');
    if (c && el) c.scrollTo({ left: el.offsetLeft - c.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [day]);

  return (
    <>
      <div ref={strip} className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-3.5 px-3.5">
        {trip.days.map((_, i) => {
          const n = i + 1;
          const active = n === day;
          return (
            <button
              key={n}
              type="button"
              data-active={active}
              onClick={() => setUI({ day: n })}
              className={cn("relative shrink-0 px-3 py-1.5 rounded-2xl border text-center min-w-[60px] transition", active ? "bg-indigo-600 text-white border-indigo-600 shadow-sm" : "bg-white text-slate-700 border-slate-200/80")}
            >
              <span className={cn("block text-[9px] font-semibold", active ? "text-indigo-100" : "text-slate-400")}>{fmtMonthDay(dayDate(trip, n))}</span>
              <span className="block text-xs font-extrabold">Day {n}</span>
              {n === today && <span className={cn("absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full", active ? "bg-white" : "bg-emerald-500")} aria-label="Today" />}
            </button>
          );
        })}
      </div>

      <div className="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-sm space-y-3">
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <DayBadge day={day}>
              Day {day} • {fmtMonthDay(dayDate(trip, day))}
            </DayBadge>
            {route.known && (
              <span className="text-[11px] font-bold text-slate-500">
                {route.estimated ? "≈" : ""}
                {fmtKm(route.km)} • {fmtDrive(route.minutes)}
              </span>
            )}
            {isToday && <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">● Today</span>}
          </div>
          <button type="button" onClick={() => setDayEdit(true)} className="flex items-center gap-1.5 mt-1.5 text-left group">
            <h2 className="text-sm font-extrabold text-slate-900 group-hover:text-indigo-700">{dayData.title}</h2>
            <Icon name="pencil" className="w-3 h-3 text-slate-400 shrink-0" />
          </button>
          <p className="text-[11px] text-slate-500 mt-0.5">
            🏨 Night Stay: <strong className="text-slate-700">{dayData.stay || "Not set"}</strong>
          </p>
          {isToday && (nowIdx >= 0 || nextIdx >= 0) && (
            <p className="text-[11px] font-semibold text-indigo-700 mt-1.5">
              {nowIdx >= 0 && <>● Now: {stops[nowIdx].place}</>}
              {nowIdx >= 0 && nextIdx >= 0 && " • "}
              {nextIdx >= 0 && (
                <>
                  Next: {stops[nextIdx].place} {fmtCountdown(nowMin, minutesOf(stops[nextIdx].time))}
                </>
              )}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCutoff(true)}
          className="w-full py-2 px-3 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 flex items-center justify-between gap-2 transition text-left"
        >
          <span className="text-[11px] font-bold text-amber-900">
            {exit ? (
              <>
                ⏱️ Latest Safe Exit: <strong>{fmtMinutes(exit.minutes)}</strong>
              </>
            ) : stops.length && stops.every((s) => s.done) ? (
              "✓ Day complete — every stop ticked off"
            ) : (
              "⏱️ No timed cutoffs on this day"
            )}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-amber-600 text-white text-[10px] font-extrabold shrink-0">Running Late?</span>
        </button>
      </div>

      {stops.length === 0 ? (
        <div className="text-center py-8 text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-200">No stops on Day {day} yet.</div>
      ) : (
        <div className="space-y-1">
          {stops.map((stop, idx) => {
            const leg = route.legs[idx];
            const next = stops[idx + 1];
            const linked = docsByStop.get(stop.id) ?? [];
            const live = isToday && idx === nowIdx && !stop.done;
            return (
              <div key={stop.id}>
                <div className={cn("bg-white rounded-2xl p-3.5 border shadow-xs flex items-start gap-3", stop.done ? "opacity-70 border-slate-200/80" : live ? "border-indigo-300 ring-2 ring-indigo-500/15" : "border-slate-200/80")}>
                  <button
                    type="button"
                    onClick={() => patchStop(trip, stop.id, { done: !stop.done })}
                    aria-label={stop.done ? `Mark ${stop.place} not done` : `Mark ${stop.place} done`}
                    aria-pressed={!!stop.done}
                    className={cn("mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition", stop.done ? "bg-emerald-500 border-emerald-500 text-white" : "border-slate-300 hover:border-emerald-500")}
                  >
                    {stop.done && <Icon name="check" className="w-3 h-3" strokeWidth={3.2} />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-indigo-600">{fmtTime(stop.time)}</span>
                      {live && <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white">NOW</span>}
                    </div>
                    <h3 className={cn("text-[13px] font-extrabold text-slate-900 leading-snug", stop.done && "line-through decoration-slate-400")}>{stop.place}</h3>
                    {stop.note && <p className="text-[11px] text-slate-500 mt-0.5">{stop.note}</p>}
                    <Chips chips={stopChips(stop)} className="mt-1.5" />
                    {linked.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {linked.map((d) => (
                          <button key={d.id} type="button" onClick={() => setViewDoc(d)} className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[10px] font-bold max-w-full truncate">
                            {VAULT_STYLE[d.category]?.emoji ?? "🎫"} {d.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => setStopEdit(stop)} aria-label={`Edit ${stop.place}`} className="p-1.5 -mr-1 rounded-lg text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 shrink-0">
                    <Icon name="pencil" className="w-3.5 h-3.5" />
                  </button>
                </div>
                {next && (
                  <div className="flex items-center pl-6 py-1.5">
                    <div className="w-0.5 h-5 bg-slate-300 mr-3" />
                    <a
                      href={mapsDirectionsUrl(stop, next)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 border border-slate-200/80 text-[10px] font-bold text-slate-600 transition"
                    >
                      🚗 {leg ? `${leg.estimated ? "≈" : ""}${fmtKm(leg.km)} • ${fmtDrive(leg.minutes)} • ` : ""}Open Maps ↗
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => setStopEdit("new")}
        className="w-full py-3 rounded-2xl bg-indigo-50 hover:bg-indigo-100 border border-dashed border-indigo-300 text-indigo-700 text-xs font-extrabold transition flex items-center justify-center gap-1.5"
      >
        <Icon name="plus" className="w-4 h-4" strokeWidth={2.5} /> Add Stop
      </button>

      {stopEdit && <StopSheet key={stopEdit === "new" ? "new" : stopEdit.id} stop={stopEdit === "new" ? null : stopEdit} day={day} onClose={() => setStopEdit(null)} />}
      {dayEdit && <DaySheet day={day} onClose={() => setDayEdit(false)} />}
      {cutoff && <CutoffSheet day={day} stops={stops} liveLate={isToday ? liveDelay(stops, nowMin) : 0} onClose={() => setCutoff(false)} />}
      {viewDoc && <DocViewer doc={viewDoc} onClose={() => setViewDoc(null)} onEdit={(d) => { setViewDoc(null); setEditDoc(d); }} />}
      {editDoc && <DocSheet doc={editDoc} onClose={() => setEditDoc(null)} />}
    </>
  );
}

// ---------------- cutoff guard ----------------

const LEVEL_STYLE: Record<Level, string> = {
  green: "bg-emerald-50 border-emerald-200 text-emerald-950",
  amber: "bg-amber-50 border-amber-200 text-amber-950",
  red: "bg-rose-50 border-rose-200 text-rose-950",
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
          <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-600">Cutoff Guard</span>
          <span className="block">Day {day}: Running Late?</span>
        </span>
      }
    >
      <p className="text-[11px] text-slate-500 -mt-2">Shifts the rest of the day by the delay and checks every gate, darshan slot and ferry closing time.</p>
      <div className={cn("grid gap-2", options.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            onClick={() => setDelay(o.key)}
            aria-pressed={delay === o.key}
            className={cn("py-2 rounded-xl text-xs font-extrabold border transition", delay === o.key ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" : "bg-slate-50 text-slate-700 border-slate-200")}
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
              <li key={c.stop.id} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold truncate">{c.stop.place}</span>
                <span className="font-bold shrink-0 tabular-nums">
                  ~{fmtMinutes(c.eta)} / closes {fmtMinutes(c.closes)} {c.buffer < 0 ? "✕" : c.buffer < 30 ? "!" : "✓"}
                </span>
              </li>
            ))}
          </ul>
        )}
        {out.last && (
          <p className="text-[11px] font-bold pt-2 border-t border-current/15">
            🏨 {stay ? `Reach ${stay}` : `Last stop`} ~{fmtMinutes(out.last.eta)}
          </p>
        )}
      </div>
      {stops.every((s) => !s.closesAt) && <p className="text-[11px] text-slate-400">Tip: add a “Closes at” time to temple, gate and ferry stops to get real cutoff warnings.</p>}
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
    <Sheet open onClose={onClose} title={stop ? "Edit Stop" : `Add Stop to Day ${day}`}>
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

        <div className="rounded-2xl border border-slate-200 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">📍 Map location</span>
            {coords ? (
              <span className="flex items-center gap-2 min-w-0">
                <a href={mapsPlaceUrl({ place, coords })} target="_blank" rel="noopener noreferrer" className="text-[11px] font-bold text-indigo-600 truncate">
                  {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                </a>
                <button type="button" onClick={() => setCoords(null)} className="text-[11px] font-bold text-rose-600 shrink-0">
                  Clear
                </button>
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">Not on the map yet</span>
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
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-xs focus:outline-none focus:border-indigo-500"
            />
            <button type="button" onClick={find} disabled={searching || !(query || place).trim()} className="px-3 py-2 rounded-xl bg-slate-900 disabled:opacity-40 text-white text-xs font-bold shrink-0">
              {searching ? "…" : "Find"}
            </button>
          </div>
          {searchErr && <p className="text-[11px] font-semibold text-amber-700">{searchErr}</p>}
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
                  className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-indigo-50 border border-slate-200"
                >
                  <span className="block text-xs font-bold text-slate-800 truncate">{h.label}</span>
                  <span className="block text-[10px] text-slate-500 truncate">{h.detail}</span>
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
            <div key={d.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-xs">
              <span className="font-bold text-indigo-800 truncate">🎫 {d.title}</span>
              <button type="button" onClick={() => linkDoc(trip, d, null)} className="text-[11px] font-bold text-slate-500 hover:text-rose-600 shrink-0">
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
            !linked.length && <p className="text-[11px] text-slate-400">Add tickets in the Vault, then link them here.</p>
          )}
        </div>

        <button type="submit" disabled={!place.trim()} className={primaryBtn}>
          {stop ? "Save Stop" : "Add to Day Timeline"}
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
    <Sheet open onClose={onClose} title={`Day ${day} • ${fmtMonthDay(dayDate(trip, day))}`}>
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

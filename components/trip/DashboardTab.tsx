"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { dayDate, fmtCountdown, fmtMonthDay, fmtTime, minutesOf, sortStops, stopStatuses, tripPhase, type StopStatus } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { formatINR } from "@/lib/money";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import { TRIP_THEME } from "@/lib/theme";
import type { Stop, TripDoc } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { DocPreview } from "./DocPreview";
import { useTripData } from "./TripContext";

export function mapsUrl(place: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

const STATUS_STYLE: Record<StopStatus, { dot: string; badge: string; label: string }> = {
  completed: { dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700", label: "Done" },
  now: { dot: "bg-orbit-600 ring-4 ring-orbit-100", badge: "bg-orbit-50 text-orbit-700", label: "Now" },
  upcoming: { dot: "bg-slate-300", badge: "bg-slate-100 text-slate-500", label: "Upcoming" },
};

export function DashboardTab() {
  const { trip, docs, photos, expenses } = useTripData();
  const now = useNow();
  const [ui, setUI] = useTripUI(trip.id);
  const [stopEdit, setStopEdit] = useState<Stop | "new" | null>(null);
  const [dayEdit, setDayEdit] = useState(false);
  const [preview, setPreview] = useState<TripDoc | null>(null);
  const pillsRef = useRef<HTMLDivElement>(null);

  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;
  const day = Math.min(trip.days.length, Math.max(1, ui.day ?? today ?? 1));
  const dayData = trip.days[day - 1];
  const stops = useMemo(() => sortStops(dayData.stops), [dayData.stops]);
  const statuses = stopStatuses(trip, day, { ...dayData, stops }, now);
  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);

  const dayPhotos = photos.filter((p) => p.day === day).length;
  const daySpend = expenses.filter((e) => e.day === day).reduce((s, e) => s + e.amountPaise, 0);

  useEffect(() => {
    const c = pillsRef.current;
    const el = c?.querySelector<HTMLElement>('[data-active="true"]');
    if (c && el) c.scrollTo({ left: el.offsetLeft - c.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [day]);

  let featuredIdx = statuses.indexOf("now");
  let heroLabel = "● Happening Now";
  if (featuredIdx < 0) {
    featuredIdx = statuses.indexOf("upcoming");
    heroLabel = "Up Next";
  }
  if (featuredIdx < 0 && stops.length) {
    featuredIdx = stops.length - 1;
    heroLabel = "Day Wrapped";
  }
  const featured = featuredIdx >= 0 ? stops[featuredIdx] : null;
  const featuredDoc = featured?.docId ? docById.get(featured.docId) : undefined;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const countdown = featured && day === today && statuses[featuredIdx] === "upcoming" ? fmtCountdown(nowMin, minutesOf(featured.time)) : null;

  const theme = TRIP_THEME[trip.theme];

  return (
    <>
      <div ref={pillsRef} className="relative flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 -mx-4 px-4">
        {trip.days.map((d, i) => {
          const n = i + 1;
          const active = n === day;
          return (
            <button
              key={n}
              type="button"
              data-active={active}
              onClick={() => setUI({ day: n })}
              className={cn(
                "relative shrink-0 px-3.5 py-2 rounded-2xl text-xs font-bold border transition flex flex-col items-center min-w-[60px]",
                active ? "bg-orbit-600 text-white border-orbit-600 shadow-md shadow-orbit-600/20" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50",
              )}
            >
              <span className={cn("text-[10px]", active ? "text-orbit-100" : "text-slate-400")}>{fmtMonthDay(dayDate(trip, n))}</span>
              <span>Day {n}</span>
              {n === today && <span className={cn("absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full", active ? "bg-white" : "bg-emerald-500")} aria-label="Today" />}
            </button>
          );
        })}
      </div>

      <div className={cn("rounded-3xl bg-linear-to-br text-white p-5 shadow-lg shadow-orbit-900/20 relative overflow-hidden", theme.gradient)}>
        <div className="w-36 h-36 rounded-full bg-white/10 absolute -right-10 -top-10 pointer-events-none" />
        <div className="relative">
          {featured ? (
            <>
              <div className="flex items-center justify-between mb-2 gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/15">{heroLabel}</span>
                <span className="text-xs font-semibold text-white/85">
                  {fmtTime(featured.time)}
                  {countdown && <span className="ml-1.5 text-white/70">• {countdown}</span>}
                </span>
              </div>
              <h3 className="text-lg font-extrabold leading-snug">{featured.place}</h3>
              <p className="text-xs text-white/80 mt-0.5">
                Day {day} • {dayData.title}
              </p>
            </>
          ) : (
            <>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/15">Day {day}</span>
              <h3 className="text-lg font-extrabold leading-snug mt-2">Nothing planned yet</h3>
              <p className="text-xs text-white/80 mt-0.5">{dayData.title} • add the first stop below</p>
            </>
          )}

          {phase.phase === "upcoming" && <p className="text-[11px] font-semibold text-white/80 mt-2">Trip starts in {phase.inDays} day{phase.inDays === 1 ? "" : "s"}</p>}
          {phase.phase === "done" && <p className="text-[11px] font-semibold text-white/80 mt-2">Trip completed — memories live on in Photos</p>}
          {today && day !== today && (
            <button type="button" onClick={() => setUI({ day: null })} className="mt-2 text-[11px] font-bold text-white underline underline-offset-2">
              Jump to today (Day {today})
            </button>
          )}

          <div className="flex flex-wrap gap-2 mt-4">
            {featured ? (
              <a href={mapsUrl(featured.place)} target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-xl bg-white text-orbit-800 font-bold text-xs shadow-sm">
                Open Maps
              </a>
            ) : (
              <button type="button" onClick={() => setStopEdit("new")} className="px-3 py-2 rounded-xl bg-white text-orbit-800 font-bold text-xs shadow-sm">
                + Add Stop
              </button>
            )}
            {featuredDoc && (
              <button type="button" onClick={() => setPreview(featuredDoc)} className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 font-semibold text-xs">
                Linked Ticket
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setUI({ photoMode: "day", photoVal: String(day) });
                navigate({ name: "trip", tripId: trip.id, tab: "photos" });
              }}
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 font-semibold text-xs"
            >
              Day Photos{dayPhotos ? ` · ${dayPhotos}` : ""}
            </button>
            <button
              type="button"
              onClick={() => {
                setUI({ expDay: day, expCategory: "All" });
                navigate({ name: "trip", tripId: trip.id, tab: "expenses" });
              }}
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 font-semibold text-xs"
            >
              Day Expenses{daySpend ? ` · ${formatINR(daySpend)}` : ""}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between px-1 gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-800">Day {day} Timeline</h3>
            <button type="button" onClick={() => setDayEdit(true)} className="flex items-center gap-1 text-xs text-slate-500 hover:text-orbit-700 min-w-0">
              <span className="truncate">{dayData.title}</span>
              <Icon name="pencil" className="w-3 h-3 shrink-0" />
            </button>
          </div>
          <button type="button" onClick={() => setStopEdit("new")} className="px-3 py-1.5 rounded-xl bg-orbit-50 hover:bg-orbit-100 text-orbit-700 text-xs font-bold shrink-0 transition">
            + Add Stop
          </button>
        </div>

        {stops.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-200">No stops on Day {day} yet.</div>
        ) : (
          <div className="space-y-3">
            {stops.map((stop, idx) => {
              const st = STATUS_STYLE[statuses[idx]];
              const doc = stop.docId ? docById.get(stop.docId) : undefined;
              return (
                <div key={stop.id} className="flex gap-3">
                  <div className="flex flex-col items-center pt-1.5">
                    <div className={cn("w-3 h-3 rounded-full shrink-0", st.dot)} />
                    {idx < stops.length - 1 && <div className="w-0.5 flex-1 bg-slate-200 my-1" />}
                  </div>
                  <div className="flex-1 min-w-0 bg-white rounded-2xl p-3.5 border border-slate-100 shadow-sm space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-400">{fmtTime(stop.time)}</span>
                        <h4 className="text-sm font-bold text-slate-800 leading-snug">{stop.place}</h4>
                        {stop.note && <p className="text-[11px] text-slate-500 mt-0.5">{stop.note}</p>}
                      </div>
                      <span className={cn("text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0", st.badge)}>{st.label}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      {doc && (
                        <button type="button" onClick={() => setPreview(doc)} className="px-2.5 py-1 rounded-lg bg-orbit-50 text-orbit-700 font-bold text-[11px]">
                          View Ticket
                        </button>
                      )}
                      <a href={mapsUrl(stop.place)} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[11px]">
                        Maps
                      </a>
                      <button type="button" onClick={() => setStopEdit(stop)} aria-label={`Edit ${stop.place}`} className="ml-auto p-1.5 rounded-lg text-slate-400 hover:text-orbit-700 hover:bg-orbit-50">
                        <Icon name="pencil" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {stopEdit && <StopSheet key={stopEdit === "new" ? "new" : stopEdit.id} stop={stopEdit === "new" ? null : stopEdit} day={day} onClose={() => setStopEdit(null)} />}
      {dayEdit && <DaySheet day={day} onClose={() => setDayEdit(false)} />}
      <DocPreview doc={preview} onClose={() => setPreview(null)} />
    </>
  );
}

function StopSheet({ stop, day, onClose }: { stop: Stop | null; day: number; onClose: () => void }) {
  const { trip, docs } = useTripData();
  const [time, setTime] = useState(stop?.time ?? "10:00");
  const [place, setPlace] = useState(stop?.place ?? "");
  const [note, setNote] = useState(stop?.note ?? "");
  const [docId, setDocId] = useState(stop?.docId ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    const next: Stop = { id: stop?.id ?? newId(), time, place: place.trim(), note: note.trim(), docId: docId || null };
    const days = trip.days.map((d, i) =>
      i !== day - 1 ? d : { ...d, stops: sortStops(stop ? d.stops.map((s) => (s.id === next.id ? next : s)) : [...d.stops, next]) },
    );
    await repo().updateTrip(trip.id, { days });
    toast(stop ? "Stop updated" : `Added to Day ${day}`);
    onClose();
  }

  async function remove() {
    if (!stop) return;
    const ok = await confirmAction({ title: "Remove this stop?", message: `“${stop.place}” will be removed from Day ${day}.`, confirmLabel: "Remove", danger: true });
    if (!ok) return;
    const days = trip.days.map((d, i) => (i !== day - 1 ? d : { ...d, stops: d.stops.filter((s) => s.id !== stop.id) }));
    await repo().updateTrip(trip.id, { days });
    toast("Stop removed");
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={stop ? "Edit Stop" : `Add Stop • Day ${day}`}>
      <form onSubmit={save} className="space-y-3.5">
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <div>
            <label className={labelCls} htmlFor="stop-time">
              Time
            </label>
            <input id="stop-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="stop-place">
              Place / Activity
            </label>
            <input id="stop-place" required maxLength={90} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g., Baga Beach Shacks" className={inputCls} />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="stop-note">
            Note (optional)
          </label>
          <input id="stop-note" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g., Carry warm jackets" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="stop-doc">
            Linked ticket / document
          </label>
          <select id="stop-doc" value={docId} onChange={(e) => setDocId(e.target.value)} className={selectCls}>
            <option value="">None</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={!place.trim()} className={primaryBtn}>
          {stop ? "Save Stop" : "Add Stop"}
        </button>
        {stop && (
          <button type="button" onClick={remove} className="w-full py-2.5 text-xs font-bold text-rose-600">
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

  async function save(e: FormEvent) {
    e.preventDefault();
    const days = trip.days.map((d, i) => (i === day - 1 ? { ...d, title: title.trim() || `Day ${day}` } : d));
    await repo().updateTrip(trip.id, { days });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={`Day ${day} • ${fmtMonthDay(dayDate(trip, day))}`}>
      <form onSubmit={save} className="space-y-3.5">
        <div>
          <label className={labelCls} htmlFor="day-title">
            Route / theme for the day
          </label>
          <input id="day-title" autoFocus maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Atal Tunnel → Jispa" className={inputCls} />
        </div>
        <button type="submit" className={primaryBtn}>
          Save
        </button>
      </form>
    </Sheet>
  );
}

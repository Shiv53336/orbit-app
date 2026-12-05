"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fmtTripRange, sortStops } from "@/lib/dates";
import { dayRoute, fmtDrive, fmtKm, tripRoute } from "@/lib/geo";
import { dayLine } from "@/lib/roads";
import { dayColor } from "@/lib/theme";
import { useTripUI, type ItinView } from "@/lib/ui-state";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { shareInvite } from "./actions";
import { ImportFlow } from "./ImportFlow";
import { DayBadge, IconButton, SectionLabel, Segmented, TabBody, TripHeader } from "./parts";
import { PrepView } from "./PrepView";
import { RouteMap, type MapDay } from "./RouteMap";
import { ScheduleView } from "./ScheduleView";
import { VideoSheet } from "./VideoSheet";
import { useTripData } from "./TripContext";

const VIEWS: { key: ItinView; label: string }[] = [
  { key: "route", label: "Route" },
  { key: "schedule", label: "Schedule" },
  { key: "prep", label: "Prep" },
];

export function ItineraryTab() {
  const { trip, docs, openSettings, pendingRequests } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const body = useRef<HTMLElement>(null);
  const [importing, setImporting] = useState<{ docId?: string } | null>(null);
  const empty = trip.days.every((d) => !d.stops.length);

  // Vault → "Import to Itinerary" lands here with the doc to read
  useEffect(() => {
    if (!ui.importDocId) return;
    setImporting({ docId: ui.importDocId });
    setUI({ importDocId: null });
  }, [ui.importDocId, setUI]);
  const fromDoc = importing?.docId ? docs.find((d) => d.id === importing.docId) : undefined;

  function setView(v: ItinView) {
    setUI({ itinView: v });
    body.current?.scrollTo({ top: 0 });
  }

  return (
    <>
      <TripHeader
        subtitle={fmtTripRange(trip)}
        right={
          <>
            <IconButton onClick={() => setImporting({})} label="Import itinerary">
              <Icon name="file" className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton onClick={() => shareInvite(trip)} label="Share invite">
              <Icon name="share" className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton onClick={openSettings} label="Orbit settings" badge={pendingRequests > 0}>
              <Icon name="settings" className="w-3.5 h-3.5" />
            </IconButton>
          </>
        }
      >
        <Segmented options={VIEWS} value={ui.itinView} onChange={setView} />
      </TripHeader>
      <TabBody bodyRef={body}>
        <div key={ui.itinView} className="p-3.5 space-y-3.5 animate-fade-up [animation-duration:0.18s]">
          {empty && ui.itinView !== "prep" && <ImportCard onImport={() => setImporting({})} />}
          {ui.itinView === "route" && <RouteView onSchedule={(day) => setUI({ itinView: "schedule", day })} />}
          {ui.itinView === "schedule" && <ScheduleView />}
          {ui.itinView === "prep" && <PrepView />}
        </div>
      </TabBody>
      {importing && (!importing.docId || fromDoc) && <ImportFlow fromDoc={fromDoc} onClose={() => setImporting(null)} />}
    </>
  );
}

/** Shown while the itinerary has no stops: the quickest way to fill it is the agent's PDF. */
function ImportCard({ onImport }: { onImport: () => void }) {
  return (
    <div className="bg-card rounded-3xl border border-line shadow-xs p-4 flex items-start gap-3">
      <span className="w-11 h-11 rounded-2xl bg-orbit-50 border border-orbit-200 text-orbit-700 flex items-center justify-center shrink-0">
        <Icon name="file" className="w-5 h-5" />
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <p className="t-title text-ink">Your itinerary is empty</p>
          <p className="t-label font-medium text-muted leading-relaxed">Import a travel-agent PDF or paste a WhatsApp plan to fill in your days, transport legs &amp; map pins.</p>
        </div>
        <button type="button" onClick={onImport} className="px-4 py-2 rounded-xl bg-orbit-600 hover:bg-orbit-700 active:scale-95 text-white t-label shadow-sm shadow-orbit-600/20 transition">
          + Import PDF Itinerary
        </button>
      </div>
    </div>
  );
}

function RouteView({ onSchedule }: { onSchedule: (day: number) => void }) {
  const { trip, photos, roadsBusy } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [expanded, setExpanded] = useState(false);
  const [video, setVideo] = useState(false);
  const focus = ui.mapDay;

  const sortedDays = useMemo(() => trip.days.map((d) => ({ ...d, stops: sortStops(d.stops) })), [trip.days]);
  const mapDays: MapDay[] = useMemo(
    () =>
      sortedDays.map((d, i) => ({
        day: i + 1,
        color: dayColor(i + 1),
        points: d.stops.filter((s) => s.coords).map((s) => ({ name: shortName(s.place), coords: s.coords! })),
        line: dayLine(d.stops),
      })),
    [sortedDays],
  );
  const total = tripRoute(trip, sortStops);
  const stats = total.known
    ? [
        { val: String(trip.days.length), lbl: "Days" },
        { val: `${total.estimated ? "≈" : ""}${total.km.toLocaleString("en-IN")}`, lbl: "km" },
        { val: `${Math.round(total.minutes / 60)}h${total.minutes % 60 >= 30 ? "+" : ""}`, lbl: "Drive" },
        { val: String(total.stops), lbl: "Stops" },
      ]
    : [
        { val: String(trip.days.length), lbl: "Days" },
        { val: String(total.stops), lbl: "Stops" },
        { val: String(trip.members.length), lbl: "Members" },
        { val: String(photos.length), lbl: "Photos" },
      ];

  return (
    <>
      <div className="bg-card rounded-3xl border border-line shadow-sm overflow-hidden">
        <div className="relative">
          <RouteMap days={mapDays} focus={focus} onFocus={(d) => setUI({ mapDay: d })} expanded={expanded} />
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
            {focus !== null && (
              <button type="button" onClick={() => setUI({ mapDay: null })} className="px-2.5 py-1.5 rounded-xl bg-card/95 text-orbit-700 t-caption shadow-md border border-line">
                Show All
              </button>
            )}
            <button type="button" onClick={() => setExpanded((e) => !e)} className="px-2.5 py-1.5 rounded-xl bg-card/95 text-ink t-caption shadow-md border border-line hover:bg-orbit-50 transition">
              {expanded ? "✕ Collapse" : "⤢ Fullscreen"}
            </button>
          </div>
        </div>
        <div className="px-3 py-2 border-t border-line flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {trip.days.map((_, i) => {
            const n = i + 1;
            const active = focus === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setUI({ mapDay: active ? null : n })}
                aria-pressed={active}
                className={cn("shrink-0 px-2.5 py-1 rounded-full t-caption border transition flex items-center gap-1", active ? "bg-ink text-warmbg border-transparent" : "bg-well text-muted border-line")}
              >
                <span className="w-2 h-2 rounded-full" style={{ background: dayColor(n) }} />
                D{n}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {stats.map((s, i) => (
          <div key={s.lbl} className="bg-card rounded-2xl p-2.5 border border-line text-center shadow-xs">
            <p className={cn("t-title tabular-nums", i === 0 ? "text-orbit-700" : "text-ink")}>{s.val}</p>
            <p className="t-caption font-medium text-muted">{s.lbl}</p>
          </div>
        ))}
      </div>

      {roadsBusy && <p className="text-[10px] font-semibold text-slate-400 text-center -mt-1.5">🛣️ Getting road routes…</p>}

      {total.stops > 0 && (
        <button
          type="button"
          onClick={() => setVideo(true)}
          className="w-full text-left bg-linear-to-br from-indigo-600 to-violet-600 rounded-3xl p-4 shadow-md shadow-indigo-600/20 flex items-center gap-3.5 active:scale-[0.99] transition"
        >
          <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center text-2xl shrink-0" aria-hidden>
            🎬
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold text-white">Make a trip video</span>
            <span className="block text-[11px] font-medium text-indigo-100 leading-snug">Your route, the 🚗 drive and photos at each stop — ready for WhatsApp Status &amp; Reels</span>
          </span>
          <span className="text-white/80 text-lg shrink-0" aria-hidden>
            →
          </span>
        </button>
      )}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}

      <div className="space-y-2.5">
        <SectionLabel right={<span className="t-caption font-medium text-muted">Tap to focus map / schedule</span>}>Day-by-Day Overview</SectionLabel>
        {sortedDays.map((d, i) => {
          const n = i + 1;
          const r = dayRoute(d.stops);
          return (
            <div
              key={n}
              role="button"
              tabIndex={0}
              onClick={() => setUI({ mapDay: n })}
              onKeyDown={(e) => e.key === "Enter" && setUI({ mapDay: n })}
              className={cn("bg-card rounded-2xl p-3.5 border shadow-xs hover:border-orbit-500 cursor-pointer transition space-y-2", focus === n ? "border-orbit-500 ring-2 ring-orbit-500/15" : "border-line")}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <DayBadge day={n} />
                  <p className="t-label text-ink truncate">{d.title}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSchedule(n);
                  }}
                  className="t-caption text-orbit-700 shrink-0 hover:underline"
                >
                  Schedule →
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-lg bg-well text-muted t-caption font-medium">
                  {r.known ? `🚗 ${r.estimated ? "≈" : ""}${fmtKm(r.km)} • ${fmtDrive(r.minutes)}` : `📍 ${d.stops.length} stop${d.stops.length === 1 ? "" : "s"}`}
                </span>
                {d.stay && <span className="px-2 py-0.5 rounded-lg bg-orbit-50 text-orbit-800 t-caption font-medium">🏨 {d.stay}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** "Srisailam — Mallikarjuna Jyotirlinga" -> "Srisailam" for map labels */
function shortName(place: string): string {
  const p = place.replace(/^(departure|depart|arrival|arrive|reach|check-?in)\b[:\s—–-]*/i, "").replace(/^(at|in)\s+/i, "");
  const head = p.split(/\s[—–-]\s|,|\(/)[0].trim();
  return (head.length > 22 ? head.slice(0, 21) + "…" : head) || place;
}

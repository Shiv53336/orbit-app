"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { sortStops, tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { dayRoute, fmtDrive, fmtKm, tripRoute } from "@/lib/geo";
import { buildMarkers } from "@/lib/mapMarkers";
import { creditLine, photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { dayLine } from "@/lib/roads";
import { dayColor } from "@/lib/theme";
import { useTripUI } from "@/lib/ui-state";
import { usePlacePhotos, type PhotoPlace } from "@/lib/usePlacePhotos";
import { dayStay, dayTitle, languageLabel, stopPlace, usePlanEnglish } from "@/lib/planText";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { ImportFlow } from "./ImportFlow";
import { Overlay, Sheet, useEscape } from "../ui/Sheet";
import { DayBadge, FilterPill, HeaderButton, SectionLabel, Segmented, TabBody, TripHeader } from "./parts";
import { RouteMap, type MapDay } from "./RouteMap";
import { ScheduleView } from "./ScheduleView";
import { VideoSheet } from "./VideoSheet";
import { useTripData } from "./TripContext";

export function ItineraryTab() {
  const { trip, docs } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en, setEn] = usePlanEnglish(trip);
  const [importing, setImporting] = useState<{ docId?: string } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);

  // Vault → "Import to Itinerary" lands here with the doc to read
  useEffect(() => {
    if (!ui.importDocId) return;
    setImporting({ docId: ui.importDocId });
    setUI({ importDocId: null });
  }, [ui.importDocId, setUI]);
  // The trip menu's "Import a plan", from any tab
  useEffect(() => {
    if (!ui.importOpen) return;
    setImporting({});
    setUI({ importOpen: false });
  }, [ui.importOpen, setUI]);
  const fromDoc = importing?.docId ? docs.find((d) => d.id === importing.docId) : undefined;
  useEscape(mapOpen, () => setMapOpen(false));

  /** The map opens on one day (a day card's Map button) or the whole trip (header). */
  function openMap(day: number | null) {
    setUI({ mapDay: day });
    setMapOpen(true);
  }

  return (
    <>
      <TripHeader
        title="Plan"
        action={
          <HeaderButton plain onClick={() => openMap(null)} label="Show the whole trip on a map">
            <Icon name="map" className="w-4 h-4 text-orbit-600" />
            <span>Map</span>
          </HeaderButton>
        }
      >
        {/* A plan imported in another language keeps an English copy; each person picks which to read */}
        {trip.planLanguage && (
          <Segmented
            options={[
              { key: "original", label: languageLabel(trip.planLanguage) },
              { key: "en", label: "English" },
            ]}
            value={en ? "en" : "original"}
            onChange={(v) => setEn(v === "en")}
          />
        )}
      </TripHeader>
      <TabBody>
        <div className="p-3.5 space-y-3.5">
          <ScheduleView onMap={openMap} onImport={() => setImporting({})} />
        </div>
      </TabBody>
      {mapOpen && (
        <Overlay>
          <div className="absolute inset-0 bg-warmbg flex flex-col animate-fade-up [animation-duration:0.18s]">
            <header className="px-4 pt-2.5 pb-3 safe-top border-b border-line flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setMapOpen(false)}
                aria-label="Back to the plan"
                className="w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0"
              >
                <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
              </button>
              <div className="min-w-0">
                <h1 className="t-title font-extrabold text-ink">Map</h1>
                <p className="t-caption font-medium text-muted truncate">{trip.name}</p>
              </div>
            </header>
            <main className="flex-1 overflow-y-auto overscroll-contain no-scrollbar p-3.5 space-y-3.5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
              <RouteView
                onSchedule={(day) => {
                  setUI({ day });
                  setMapOpen(false);
                }}
              />
            </main>
          </div>
        </Overlay>
      )}
      {importing && (!importing.docId || fromDoc) && <ImportFlow fromDoc={fromDoc} onClose={() => setImporting(null)} />}
    </>
  );
}

function RouteView({ onSchedule }: { onSchedule: (day: number) => void }) {
  const { trip, photos, roadsBusy } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [ui, setUI] = useTripUI(trip.id);
  const [expanded, setExpanded] = useState(false);
  const [video, setVideo] = useState(false);
  const mapCard = useRef<HTMLDivElement>(null);
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;
  const focus = ui.mapDay;

  const sortedDays = useMemo(() => trip.days.map((d) => ({ ...d, stops: sortStops(d.stops) })), [trip.days]);
  // A photo of each place for its marker, looked up by the stop's English name near its pin
  const online = useOnline();
  const [credits, setCredits] = useState(false);
  const photoPlaces: PhotoPlace[] = useMemo(() => sortedDays.flatMap((d) => d.stops.filter((s) => s.coords).map((s) => ({ name: stopPlace(s, true), coords: s.coords! }))), [sortedDays]);
  const placePhotos = usePlacePhotos(photoPlaces, online);
  const mapDays: MapDay[] = useMemo(
    () =>
      sortedDays.map((d, i) => ({
        day: i + 1,
        color: dayColor(i + 1),
        points: d.stops.filter((s) => s.coords).map((s) => ({ name: shortName(stopPlace(s, en)), coords: s.coords!, photo: placePhotos[photoKey(stopPlace(s, true), s.coords!)] })),
        line: dayLine(d.stops),
      })),
    [sortedDays, en, placePhotos],
  );
  // The photos that are on a marker, once each, for the credits list
  const shownPhotos = useMemo(() => {
    const { pins, dots } = buildMarkers(mapDays);
    const bySource = new Map<string, PlacePhoto>();
    for (const m of [...pins, ...dots]) if (m.photo) bySource.set(m.photo.source, m.photo);
    return [...bySource.values()];
  }, [mapDays]);
  const total = tripRoute(trip, sortStops);
  const stats = total.known
    ? [
        { val: String(trip.days.length), lbl: "days" },
        { val: `${total.estimated ? "≈" : ""}${total.km.toLocaleString("en-IN")}`, lbl: "km" },
        { val: `${Math.round(total.minutes / 60)}h`, lbl: "driving" },
        { val: String(total.stops), lbl: "stops" },
      ]
    : [
        { val: String(trip.days.length), lbl: "days" },
        { val: String(total.stops), lbl: "stops" },
        { val: String(trip.members.length), lbl: "members" },
        { val: String(photos.length), lbl: "photos" },
      ];

  /** Tapping a day focuses it on the map — and brings the map into view, so the tap visibly does something. */
  function focusDay(n: number) {
    setUI({ mapDay: n });
    mapCard.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      <div ref={mapCard} className="bg-card rounded-3xl border border-line shadow-sm overflow-hidden scroll-mt-3">
        <div className="relative">
          <RouteMap days={mapDays} focus={focus} onFocus={(d) => setUI({ mapDay: d })} expanded={expanded} />
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-2">
            {focus !== null && (
              <button type="button" onClick={() => setUI({ mapDay: null })} className="min-h-11 px-3.5 rounded-full bg-card/95 text-ink t-label font-bold shadow-md border border-line">
                Show all days
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-label={expanded ? "Make the map smaller" : "Make the map bigger"}
              className="w-11 h-11 rounded-full bg-card/95 text-ink shadow-md border border-line hover:bg-well flex items-center justify-center transition"
            >
              <Icon name={expanded ? "collapse" : "expand"} className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
          </div>
        </div>
        <div className="px-3 py-2.5 border-t border-line flex items-center gap-2 overflow-x-auto no-scrollbar">
          <FilterPill active={focus === null} onClick={() => setUI({ mapDay: null })}>
            All days
          </FilterPill>
          {trip.days.map((_, i) => {
            const n = i + 1;
            return (
              <FilterPill key={n} active={focus === n} onClick={() => setUI({ mapDay: focus === n ? null : n })}>
                <span className="w-2 h-2 rounded-full" style={{ background: dayColor(n) }} aria-hidden />
                Day {n}
                {n === today ? " · Today" : ""}
              </FilterPill>
            );
          })}
        </div>
        {shownPhotos.length > 0 && (
          <button type="button" onClick={() => setCredits(true)} className="w-full min-h-11 px-3.5 border-t border-line flex items-center gap-2 text-left t-caption font-medium text-muted hover:bg-well/50 transition">
            <Icon name="camera" className="w-4 h-4 shrink-0" strokeWidth={1.9} />
            <span className="flex-1 min-w-0 truncate">Place photos from Wikimedia Commons</span>
            <span className="font-bold text-orbit-700 shrink-0">Credits</span>
          </button>
        )}
      </div>
      {credits && (
        <Sheet open onClose={() => setCredits(false)} title="Photo credits">
          <p className="t-caption font-medium text-muted mb-3">These photos come from Wikipedia and Wikimedia Commons. Tap one to see the original, its author and its licence.</p>
          <ul className="space-y-2">
            {shownPhotos.map((p) => (
              <li key={p.source}>
                <a href={p.source} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-2.5 rounded-2xl border border-line bg-card hover:border-orbit-500 transition">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.thumb} alt="" referrerPolicy="no-referrer" className="w-12 h-12 rounded-xl object-cover bg-well shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block t-label font-bold text-ink truncate">{p.title}</span>
                    <span className="block t-caption font-medium text-muted line-clamp-2">{creditLine(p)}</span>
                  </span>
                  <Icon name="external" className="w-4 h-4 text-muted shrink-0" strokeWidth={1.9} />
                </a>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      <div className="grid grid-cols-4 bg-card rounded-2xl border border-line shadow-xs py-3">
        {stats.map((s, i) => (
          <div key={s.lbl} className={cn("text-center", i > 0 && "border-l border-line")}>
            <p className="t-title font-extrabold tabular-nums text-ink">{s.val}</p>
            <p className="t-caption font-medium text-muted">{s.lbl}</p>
          </div>
        ))}
      </div>

      {roadsBusy && (
        <p className="t-caption font-medium text-muted text-center -mt-1.5 flex items-center justify-center gap-1.5">
          <Icon name="car" className="w-4 h-4" strokeWidth={1.9} />
          Getting road routes…
        </p>
      )}

      {total.stops > 0 && (
        <button
          type="button"
          onClick={() => setVideo(true)}
          className="w-full min-h-16 text-left bg-card border border-line rounded-2xl p-3.5 shadow-xs flex items-center gap-3 hover:border-orbit-500 active:scale-[0.99] transition"
        >
          <span className="w-11 h-11 rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center shrink-0">
            <Icon name="video" className="w-5 h-5" strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block t-label font-bold text-ink">Make a trip video</span>
            <span className="block t-caption font-medium text-muted">Your route, the drive and photos at each stop — for WhatsApp Status and Reels</span>
          </span>
          <Icon name="chevronRight" className="w-5 h-5 text-muted shrink-0" />
        </button>
      )}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}

      <div className="space-y-2.5">
        <SectionLabel>Day by day</SectionLabel>
        {sortedDays.map((d, i) => {
          const n = i + 1;
          const r = dayRoute(d.stops);
          return (
            <div
              key={n}
              className={cn("bg-card rounded-2xl border shadow-xs transition flex items-stretch", focus === n ? "border-orbit-500 ring-2 ring-orbit-500/15" : "border-line")}
            >
              <button type="button" onClick={() => focusDay(n)} aria-label={`Show Day ${n} on the map`} className="flex-1 min-w-0 text-left p-3.5 space-y-2 rounded-l-2xl hover:bg-well/50 transition">
                <div className="flex items-start gap-2">
                  <DayBadge day={n}>{n === today ? `Day ${n} · Today` : undefined}</DayBadge>
                  <p className="t-label text-ink line-clamp-2">{dayTitle(d, en)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 t-caption font-medium text-muted">
                  {r.known ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="car" className="w-4 h-4" strokeWidth={1.9} />
                      {r.estimated ? "≈" : ""}
                      {fmtKm(r.km)} · {fmtDrive(r.minutes)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="pin" className="w-4 h-4" strokeWidth={1.9} />
                      {d.stops.length} stop{d.stops.length === 1 ? "" : "s"}
                    </span>
                  )}
                  {d.stay && (
                    <span className="inline-flex items-center gap-1.5 text-ink">
                      <Icon name="bed" className="w-4 h-4 text-muted" strokeWidth={1.9} />
                      {dayStay(d, en)}
                    </span>
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onSchedule(n)}
                aria-label={`Open the Day ${n} schedule`}
                className="w-12 shrink-0 flex items-center justify-center text-muted hover:text-ink border-l border-line rounded-r-2xl hover:bg-well/50 transition"
              >
                <Icon name="chevronRight" className="w-5 h-5" />
              </button>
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

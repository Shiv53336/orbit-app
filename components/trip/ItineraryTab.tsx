"use client";

import { ImportFlow, RouteMap, VideoSheet } from "../lazy";
import { useEffect, useMemo, useRef, useState } from "react";
import { sortStops, tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { getPrefs, setPrefs } from "@/lib/storage";
import { takeHeldShared, type SharedIn } from "@/lib/shareIn";
import { dayRoute, fmtDrive, fmtKm, tripRoute } from "@/lib/geo";
import { buildMarkers } from "@/lib/mapMarkers";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { dayLine } from "@/lib/roads";
import { dayColor } from "@/lib/theme";
import { useTripUI } from "@/lib/ui-state";
import { usePlacePhotos, type PhotoPlace } from "@/lib/usePlacePhotos";
import { dayStay, dayTitle, languageLabel, stopPlace, usePlanEnglish } from "@/lib/planText";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { InviteGroupCard } from "./InviteGroupCard";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { Overlay, useEscape } from "../ui/Sheet";
import { DayBadge, FilterPill, HeaderButton, SectionLabel, Segmented, TabBody, TripHeader } from "./parts";
import type { MapDay } from "./RouteMap";
import { ScheduleView } from "./ScheduleView";
import { useTripData } from "./TripContext";

export function ItineraryTab() {
  const { trip, docs } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en, setEn] = usePlanEnglish(trip);
  const [importing, setImporting] = useState<{ docId?: string; shared?: SharedIn } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);

  // Vault → "Import to Plan" lands here with the doc to read
  useEffect(() => {
    if (!ui.importDocId) return;
    setImporting({ docId: ui.importDocId });
    setUI({ importDocId: null });
  }, [ui.importDocId, setUI]);
  // The trip menu's "Import a plan", from any tab
  useEffect(() => {
    if (!ui.importOpen) return;
    // Something shared to Orbit from another app comes along (Android)
    setImporting({ shared: takeHeldShared() ?? undefined });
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
          <InviteGroupCard />
          <ScheduleView onMap={openMap} onImport={() => setImporting({})} stickyTop={<PlanMapStrip onOpen={openMap} />} />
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
                <h1 className="t-title font-bold text-ink">Map</h1>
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
      {importing && (!importing.docId || fromDoc) && <ImportFlow fromDoc={fromDoc} shared={importing.shared} onClose={() => setImporting(null)} />}
    </>
  );
}

/**
 * The map strip at the top of the Plan (UX-17): 160 px of route that follows the day card in
 * view, opens the full map on a tap, and folds away with one tap (remembered per trip).
 * No map code loads until the Plan has drawn.
 */
function PlanMapStrip({ onOpen }: { onOpen: (day: number | null) => void }) {
  const { trip } = useTripData();
  const [ui] = useTripUI(trip.id);
  const [en] = usePlanEnglish(trip);
  const box = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(() => !!getPrefs().mapStripHidden?.[trip.id]);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState<number | null>(null);
  const only = typeof ui.day === "number" ? ui.day : null;
  const focus = only ?? inView;

  const mapDays: MapDay[] = useMemo(
    () =>
      trip.days.map((d, i) => {
        const stops = sortStops(d.stops);
        return { day: i + 1, color: dayColor(i + 1), points: stops.filter((s) => s.coords).map((s) => ({ name: shortName(stopPlace(s, en)), coords: s.coords! })), line: dayLine(stops) };
      }),
    [trip.days, en],
  );
  const hasPoints = mapDays.some((d) => d.points.length > 0);

  // After the Plan has drawn, not before
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // The day card under the pinned area is the one the strip shows
  useEffect(() => {
    const scroller = box.current?.closest("main");
    if (!scroller || hidden || only !== null) return;
    let frame = 0;
    const pick = () => {
      frame = 0;
      const pinned = scroller.querySelector("[data-plan-sticky]")?.getBoundingClientRect().bottom ?? 0;
      for (const sec of scroller.querySelectorAll<HTMLElement>("section[data-day]")) {
        if (sec.getBoundingClientRect().bottom > pinned + 32) {
          setInView(Number(sec.dataset.day));
          return;
        }
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(pick);
    };
    pick();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [hidden, only, trip.days.length]);

  function fold(next: boolean) {
    setHidden(next);
    setPrefs({ mapStripHidden: { ...getPrefs().mapStripHidden, [trip.id]: next } });
  }

  if (!hasPoints) return null;
  if (hidden)
    return (
      <div ref={box} className="px-3.5 pb-1.5">
        <button type="button" onClick={() => fold(false)} aria-expanded={false} className="w-full min-h-11 px-3 rounded-xl bg-card border border-line t-label font-bold text-orbit-700 flex items-center gap-2">
          <Icon name="map" className="w-4 h-4" />
          Show the map
          <Icon name="chevronDown" className="w-4 h-4 ml-auto" />
        </button>
      </div>
    );
  return (
    <div ref={box} className="px-3.5 pb-2">
      <div className="relative rounded-2xl overflow-hidden border border-line bg-well h-[160px]">
        {ready && <RouteMap days={mapDays} focus={focus} onFocus={() => undefined} expanded={false} strip />}
        <button type="button" onClick={() => onOpen(focus)} aria-label={focus ? `Open the map on Day ${focus}` : "Open the map of the whole trip"} className="absolute inset-0 z-[5]" />
        {focus !== null && <span className="absolute top-2 left-2 z-[6] px-2.5 py-1 rounded-lg bg-card/95 border border-line t-caption font-bold text-ink pointer-events-none">Day {focus}</span>}
        <button type="button" onClick={() => fold(true)} aria-expanded aria-label="Fold the map away" className="absolute top-0 right-0 z-[6] w-11 h-11 flex items-start justify-end p-1.5">
          <span className="w-8 h-8 rounded-full bg-card/95 border border-line flex items-center justify-center">
            <Icon name="chevronDown" className="w-4 h-4 rotate-180" />
          </span>
        </button>
      </div>
    </div>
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
        { val: `${total.estimated ? "≈" : ""}${total.km.toLocaleString()}`, lbl: "km" },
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
      {credits && <PhotoCreditsSheet photos={shownPhotos} onClose={() => setCredits(false)} />}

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

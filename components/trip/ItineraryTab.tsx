"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { sortStops, tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { dayRoute, fmtKm, tripRoute } from "@/lib/geo";
import { buildMarkers } from "@/lib/mapMarkers";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { dayLine } from "@/lib/roads";
import { dayColor } from "@/lib/theme";
import { useTripUI, type PlanView, type TripUI } from "@/lib/ui-state";
import { usePlacePhotos, type PhotoPlace } from "@/lib/usePlacePhotos";
import { dayStay, dayTitle, languageLabel, stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { switchTab } from "@/lib/router";
import { SlidingTabs, RollingNumber, type SlidingTab } from "../ui/SlidingTabs";
import { PhotoThumb } from "./PhotosTab";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { ImportFlow } from "./ImportFlow";
import { AgencyBanner } from "../agency/AgencyBanner";
import { InviteGroupCard } from "./InviteGroupCard";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { DayBadge, FilterPill, SectionLabel, Segmented, TabBody, TripHeader } from "./parts";
import { RouteMap, type MapDay } from "./RouteMap";
import { ScheduleView } from "./ScheduleView";
import { VideoSheet } from "./VideoSheet";
import { useTripData } from "./TripContext";

export function ItineraryTab() {
  const { trip, docs, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en, setEn] = usePlanEnglish(trip);
  const [importing, setImporting] = useState<{ docId?: string } | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;

  // Vault → "Import to Plan" lands here with the doc to read
  useEffect(() => {
    if (!ui.importDocId) return;
    setImporting({ docId: ui.importDocId });
    setUI({ importDocId: null });
  }, [ui.importDocId, setUI]);
  // The trip menu's "Import a plan", from any tab
  useEffect(() => {
    if (!ui.importOpen) return;
    setImporting({});
    setUI({ importOpen: false, planView: "plan" });
  }, [ui.importOpen, setUI]);
  const fromDoc = importing?.docId ? docs.find((d) => d.id === importing.docId) : undefined;

  /** Switch the sliding tabs and bring them to the top, so the switch visibly lands */
  function show(view: PlanView, patch: Partial<TripUI> = {}) {
    setUI({ ...patch, planView: view });
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  /** A day card's Map button, or the whole trip */
  function openMap(day: number | null) {
    show("map", { mapDay: day });
  }

  const notesCount = trip.days.reduce((n, d) => n + d.stops.filter((s) => s.note?.trim()).length, 0);
  const view = ui.planView;
  const tabs: SlidingTab<PlanView>[] = [
    { key: "plan", label: "Plan", icon: "calendar" },
    { key: "map", label: "Map", icon: "map" },
    { key: "photos", label: "Photos", icon: "image", badge: photos.length || undefined },
    { key: "notes", label: "Notes", icon: "file", badge: notesCount || undefined },
  ];

  return (
    <>
      <TabBody>
        <TripHeader title="Plan" variant="hero" />
        <div className="relative -mt-6 rounded-t-[28px] bg-warmbg min-h-[60vh]">
          <div ref={tabsRef} className="sticky top-0 z-20 rounded-t-[28px] bg-warmbg px-3.5 pt-3 pb-2 scroll-mt-0">
            <SlidingTabs tabs={tabs} value={view} onChange={(v) => setUI({ planView: v })} label="Trip page" tone="card" idPrefix="tp" />
          </div>

          <div key={view} id={`tp-panel-${view}`} role="tabpanel" aria-labelledby={`tp-tab-${view}`} className="px-3.5 pt-1.5 pb-4 space-y-3.5 animate-fade-up [animation-duration:0.22s]">
            {view === "plan" && (
              <>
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
                <ImportBanner onImport={() => setImporting({})} />
                <AgencyBanner />
                <InviteGroupCard />
                <ScheduleView onMap={openMap} onImport={() => setImporting({})} />
              </>
            )}
            {view === "map" && (
              <>
                <RouteReplay focus={ui.mapDay ?? today} />
                <RouteView onSchedule={(day) => show("plan", { day })} />
              </>
            )}
            {view === "photos" && <PhotosByStop />}
            {view === "notes" && <NotesPanel />}
          </div>
        </div>
      </TabBody>

      {view === "plan" && trip.days.length > 0 && (
        // The dock: the two things people do most on the plan, always one tap away
        <div className="absolute inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 px-4 flex justify-center gap-2 pointer-events-none">
          <button
            type="button"
            onClick={() => setUI({ addStopDay: today ?? (typeof ui.day === "number" ? ui.day : 1) })}
            className="pointer-events-auto press min-h-12 px-5 rounded-full bg-orbit-600 text-white t-body font-semibold shadow-deep inline-flex items-center gap-2"
          >
            <Icon name="plus" className="w-5 h-5" strokeWidth={2.6} />
            Add a stop
          </button>
          <button
            type="button"
            onClick={() => setImporting({})}
            className="pointer-events-auto press min-h-12 px-4 rounded-full bg-card border border-line text-ink t-body font-semibold shadow-lift inline-flex items-center gap-2"
          >
            <Icon name="file" className="w-[18px] h-[18px] text-orbit-600" strokeWidth={2.2} />
            Import
          </button>
        </div>
      )}
      {importing && (!importing.docId || fromDoc) && <ImportFlow fromDoc={fromDoc} onClose={() => setImporting(null)} />}
    </>
  );
}

/** Navy card at the top of the plan: bring a plan in from a PDF, a screenshot or a pasted message */
function ImportBanner({ onImport }: { onImport: () => void }) {
  return (
    <button
      type="button"
      onClick={onImport}
      className="press w-full text-left rounded-[22px] p-4 bg-gradient-to-br from-orbit-600 to-orbit-800 text-white shadow-lift flex items-center gap-3 overflow-hidden relative"
    >
      <span className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
        <Icon name="file" className="w-5 h-5 text-gold-400" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block t-body font-semibold">Import a plan</span>
        <span className="block t-label text-white/75">PDF, screenshot or WhatsApp text. Orbit reads the stops for you.</span>
      </span>
      <Icon name="chevronRight" className="w-5 h-5 text-white/70 shrink-0" />
    </button>
  );
}

/**
 * The route drawing itself: the day's stops projected onto a small canvas, the line drawn from the
 * first stop to the last, pins arriving one after another and a dot travelling the route.
 */
function RouteReplay({ focus }: { focus: number | null }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [run, setRun] = useState(0);
  const reduced = useReducedMotion();
  const days = useMemo(() => trip.days.map((d) => sortStops(d.stops)), [trip.days]);
  const shownDays = focus !== null && days[focus - 1] ? [focus] : days.map((_, i) => i + 1);
  const all = shownDays.flatMap((n) => days[n - 1].filter((s) => s.coords).map((s) => ({ n, s })));
  if (all.length < 2) return null;

  const W = 320;
  const H = 180;
  const pad = 22;
  const lats = all.map((p) => p.s.coords!.lat);
  const lngs = all.map((p) => p.s.coords!.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const span = Math.max(maxLat - minLat, (maxLng - minLng) * 0.9, 0.01);
  const sx = (W - pad * 2) / span;
  const sy = (H - pad * 2) / span;
  const k = Math.min(sx, sy);
  const ox = (W - (maxLng - minLng) * k) / 2;
  const oy = (H - (maxLat - minLat) * k) / 2;
  const pt = (c: { lat: number; lng: number }) => [ox + (c.lng - minLng) * k, oy + (maxLat - c.lat) * k] as const;
  const paths = shownDays
    .map((n) => {
      const pts = days[n - 1].filter((s) => s.coords).map((s) => pt(s.coords!));
      return { n, d: pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" "), count: pts.length };
    })
    .filter((p) => p.count > 1);
  const km = focus !== null ? dayRoute(days[focus - 1] ?? []) : null;
  const total = km ?? tripRoute(trip, sortStops);
  const first = all[0];
  const last = all[all.length - 1];

  return (
    <div className="bg-card rounded-[22px] border border-line shadow-lift overflow-hidden">
      <div className="px-4 pt-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="t-label font-semibold text-muted">{focus !== null ? `Day ${focus} route` : "The whole trip"}</p>
          <p className="t-body font-semibold text-ink truncate">
            {shortName(stopPlace(first.s, en))} to {shortName(stopPlace(last.s, en))}
          </p>
        </div>
        {total.known && (
          <p className="t-headline text-orbit-600 tabular-nums shrink-0">
            <RollingNumber value={Math.round(total.km)} format={(v) => `${total.estimated ? "≈" : ""}${Math.round(v).toLocaleString()}`} />
            <span className="t-label font-semibold text-muted"> km</span>
          </p>
        )}
      </div>
      <svg key={run} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label={`Route with ${all.length} stops`}>
        {paths.map((p) => (
          <path key={`bg${p.n}`} d={p.d} fill="none" stroke="var(--color-line)" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {paths.map((p) => (
          <path key={p.n} id={`rr-${run}-${p.n}`} d={p.d} pathLength={1} fill="none" stroke={dayColor(p.n)} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" className={reduced ? "" : "draw-line"} />
        ))}
        <g className={reduced ? "" : "stagger"}>
          {all.map(({ s, n }, i) => {
            const [x, y] = pt(s.coords!);
            return (
              <g key={s.id} style={{ ["--i" as string]: i + 3, transformOrigin: `${x}px ${y}px` }}>
                <circle cx={x} cy={y} r={6} fill="var(--color-card)" stroke={dayColor(n)} strokeWidth={3} />
              </g>
            );
          })}
        </g>
        {!reduced &&
          paths.map((p) => (
            <circle key={`dot${p.n}`} r={5} fill="var(--color-gold-400)" stroke="var(--color-card)" strokeWidth={2}>
              <animateMotion dur="2.4s" fill="freeze" path={p.d} />
            </circle>
          ))}
      </svg>
      <div className="px-3 pb-3 flex items-center justify-between gap-2">
        <p className="t-label text-muted pl-1">{all.length} stops</p>
        <button type="button" onClick={() => setRun((r) => r + 1)} className="press min-h-10 px-3.5 rounded-full bg-orbit-50 text-orbit-700 t-label font-semibold inline-flex items-center gap-1.5">
          <Icon name="navigate" className="w-4 h-4" strokeWidth={2.2} />
          Play the route again
        </button>
      </div>
    </div>
  );
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

/** Photos under the cover, picked by stop: the chips come from the stops that have photos */
function PhotosByStop() {
  const { trip, photos } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [ui, setUI] = useTripUI(trip.id);
  const stops = useMemo(() => trip.days.flatMap((d, i) => sortStops(d.stops).map((s) => ({ s, day: i + 1 }))), [trip.days]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of photos) if (p.stopId) m.set(p.stopId, (m.get(p.stopId) ?? 0) + 1);
    return m;
  }, [photos]);
  const withPhotos = stops.filter(({ s }) => counts.has(s.id));
  const pick = ui.planPhotoStop && counts.has(ui.planPhotoStop) ? ui.planPhotoStop : null;
  const shown = (pick ? photos.filter((p) => p.stopId === pick) : photos).slice().sort((a, b) => (b.takenAt ?? b.uploadedAt) - (a.takenAt ?? a.uploadedAt));

  if (!photos.length)
    return (
      <div className="bg-card rounded-[22px] border border-line p-6 text-center space-y-2">
        <Icon name="image" className="w-8 h-8 mx-auto text-orbit-400" strokeWidth={1.6} />
        <p className="t-body font-semibold text-ink">No photos yet</p>
        <p className="t-label text-muted">Photos the group adds are sorted by stop here.</p>
        <button type="button" onClick={() => switchTab(trip.id, "photos")} className="press mt-1 min-h-11 px-4 rounded-full bg-orbit-600 text-white t-label font-semibold">
          Add photos
        </button>
      </div>
    );

  return (
    <>
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5" role="group" aria-label="Photos by stop">
        <FilterPill active={pick === null} onClick={() => setUI({ planPhotoStop: null })}>
          All · {photos.length}
        </FilterPill>
        {withPhotos.map(({ s, day }) => (
          <FilterPill key={s.id} active={pick === s.id} onClick={() => setUI({ planPhotoStop: pick === s.id ? null : s.id })}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: dayColor(day) }} aria-hidden />
            {shortName(stopPlace(s, en))} · {counts.get(s.id)}
          </FilterPill>
        ))}
      </div>
      <div key={pick ?? "all"} className="grid grid-cols-3 gap-1.5 stagger">
        {shown.slice(0, 60).map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              if (p.day) setUI({ photoDay: p.day });
              switchTab(trip.id, "photos");
            }}
            aria-label={p.caption || "Open in Photos"}
            className="press aspect-square rounded-xl overflow-hidden bg-well"
            style={{ ["--i" as string]: Math.min(i, 12) }}
          >
            <PhotoThumb photo={p} />
          </button>
        ))}
      </div>
      {shown.length > 60 && (
        <button type="button" onClick={() => switchTab(trip.id, "photos")} className="w-full min-h-11 t-label font-semibold text-orbit-700">
          See all {shown.length} in Photos
        </button>
      )}
      {photos.length > 0 && !withPhotos.length && <p className="t-label text-muted text-center">These photos aren&apos;t matched to a stop yet. Orbit matches them by where and when they were taken.</p>}
    </>
  );
}

/** Notes under the cover: every stop's note, day by day */
function NotesPanel() {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const days = trip.days
    .map((d, i) => ({ n: i + 1, d, notes: sortStops(d.stops).filter((s) => s.note?.trim()) }))
    .filter((x) => x.notes.length);
  if (!days.length)
    return (
      <div className="bg-card rounded-[22px] border border-line p-6 text-center space-y-2">
        <Icon name="file" className="w-8 h-8 mx-auto text-orbit-400" strokeWidth={1.6} />
        <p className="t-body font-semibold text-ink">No notes yet</p>
        <p className="t-label text-muted">Notes you add to a stop, like what to carry or a dress code, show up here.</p>
      </div>
    );
  return (
    <div className="space-y-3 stagger">
      {days.map(({ n, d, notes }, i) => (
        <section key={n} className="bg-card rounded-[22px] border border-line shadow-lift p-4 space-y-2.5" style={{ ["--i" as string]: i }}>
          <div className="flex items-center gap-2">
            <DayBadge day={n} />
            <p className="t-label text-muted truncate">{dayTitle(d, en)}</p>
          </div>
          {notes.map((s) => (
            <div key={s.id} className="flex gap-2.5">
              <span className="w-1 rounded-full shrink-0" style={{ background: dayColor(n) }} aria-hidden />
              <div className="min-w-0">
                <p className="t-label font-semibold text-ink">{stopPlace(s, en)}</p>
                <p className="t-body text-ink/85 whitespace-pre-line">{stopNote(s, en)}</p>
              </div>
            </div>
          ))}
        </section>
      ))}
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
        { val: String(total.stops), lbl: "stops" },
        { val: String(photos.length), lbl: "photos" },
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
              <button type="button" onClick={() => setUI({ mapDay: null })} className="min-h-11 px-3.5 rounded-full bg-card/95 text-ink t-label font-semibold shadow-md border border-line">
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
          <button type="button" onClick={() => setCredits(true)} className="w-full min-h-11 px-3.5 border-t border-line flex items-center gap-2 text-left t-label text-muted hover:bg-well/50 transition">
            <Icon name="camera" className="w-4 h-4 shrink-0" strokeWidth={1.9} />
            <span className="flex-1 min-w-0 truncate">Place photos from Wikimedia Commons</span>
            <span className="font-semibold text-orbit-700 shrink-0">Credits</span>
          </button>
        )}
      </div>
      {credits && <PhotoCreditsSheet photos={shownPhotos} onClose={() => setCredits(false)} />}

      <div className="grid grid-cols-4 bg-card rounded-2xl border border-line shadow-xs py-3">
        {stats.map((s, i) => (
          <div key={s.lbl} className={cn("text-center", i > 0 && "border-l border-line")}>
            <p className="t-title tabular-nums text-ink">{s.val}</p>
            <p className="t-label text-muted">{s.lbl}</p>
          </div>
        ))}
      </div>

      {roadsBusy && (
        <p className="t-label text-muted text-center -mt-1.5 flex items-center justify-center gap-1.5">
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
            <span className="block t-label font-semibold text-ink">Make a trip video</span>
            <span className="block t-label text-muted">Your route, the drive and photos at each stop — for WhatsApp Status and Reels</span>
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
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 t-label text-muted">
                  {r.known ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="car" className="w-4 h-4" strokeWidth={1.9} />
                      {r.estimated ? "≈" : ""}
                      {fmtKm(r.km)}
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

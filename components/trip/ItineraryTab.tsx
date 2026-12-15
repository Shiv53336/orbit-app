"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dayDate, minutesOf, sortStops, tripPhase } from "@/lib/dates";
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
import { SlidingTabs, type SlidingTab } from "../ui/SlidingTabs";
import { PhotoMasonry, PlaceTiles } from "./photos/PlaceTiles";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { ImportFlow } from "./ImportFlow";
import { AgencyBanner } from "../agency/AgencyBanner";
import { InviteGroupCard } from "./InviteGroupCard";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { FilterPill, PanelHead, pinsToCheck, Segmented, SOFT_CARD, TabBody, TripHeader } from "./parts";
import { RouteMap, type MapDay } from "./RouteMap";
import { ScheduleView } from "./ScheduleView";
import { VideoSheet } from "./VideoSheet";
import { useTripData } from "./TripContext";
import type { Photo } from "@/lib/types";

export function ItineraryTab() {
  const { trip, docs } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en, setEn] = usePlanEnglish(trip);
  const [importing, setImporting] = useState<{ docId?: string } | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLElement | null>(null);
  const now = useNow(60_000);
  // The dock slides away while the list scrolls down, so it never sits on a day card, and comes back on
  // the way up or at the end of the page (where the page's bottom padding keeps it clear of the last card).
  const [dockShown, setDockShown] = useState(true);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    let last = el.scrollTop;
    const onScroll = () => {
      const y = el.scrollTop;
      const atEnd = y + el.clientHeight >= el.scrollHeight - 24;
      if (atEnd || y < 48) setDockShown(true);
      else if (y > last + 8) setDockShown(false);
      else if (y < last - 8) setDockShown(true);
      if (atEnd || Math.abs(y - last) > 8) last = y;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);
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

  /** Switch the sliding tabs and bring them into view, so the switch visibly lands */
  function show(view: PlanView, patch: Partial<TripUI> = {}) {
    setUI({ ...patch, planView: view });
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  /** A day card's Map button, or the whole trip */
  function openMap(day: number | null) {
    show("map", { mapDay: day });
  }
  /** The dock's "Add a stop": today, the picked day, or Day 1; from another tab it opens on the plan */
  function addStop() {
    setUI({ planView: "plan", addStopDay: today ?? (typeof ui.day === "number" ? ui.day : 1) });
  }

  const view = ui.planView;
  const tabs: SlidingTab<PlanView>[] = [
    { key: "plan", label: "Plan", icon: "calendar" },
    { key: "map", label: "Map", icon: "pin" },
    { key: "photos", label: "Photos", icon: "image" },
    { key: "notes", label: "Notes", icon: "file" },
  ];

  return (
    <>
      <TabBody bodyRef={body}>
        <TripHeader title="Plan" variant="hero" />
        {/* pb: with the scroll area's own padding, the last card clears the dock and the bottom nav */}
        <div className="relative z-20 -mt-8 rounded-t-[32px] bg-warmbg min-h-[60vh] px-4 pt-4 pb-16">
          <div ref={tabsRef} className="scroll-mt-16">
            <SlidingTabs tabs={tabs} value={view} onChange={(v) => setUI({ planView: v })} label="Trip page" tone="chips" idPrefix="tp" />
          </div>

          <div key={view} id={`tp-panel-${view}`} role="tabpanel" aria-labelledby={`tp-tab-${view}`} className="pt-4 space-y-3 animate-fade-up [animation-duration:0.22s]">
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
                <AgencyBanner />
                <ScheduleView onMap={openMap} onImport={() => setImporting({})} />
                <InviteGroupCard />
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

      {trip.days.length > 0 && (
        // The dock: one full-width "Add a stop" above the bottom nav. It slides away while the list scrolls down.
        <div
          data-dock
          onFocus={() => setDockShown(true)}
          className={cn(
            "absolute inset-x-0 bottom-[calc(4.75rem+var(--safe-b))] z-20 px-4 pointer-events-none transition-[transform,opacity] duration-300 [transition-timing-function:var(--ease-soft)] motion-reduce:transition-none",
            dockShown ? "translate-y-0 opacity-100" : "translate-y-[calc(100%+5.5rem)] opacity-0 motion-reduce:translate-y-0 [&>*]:!pointer-events-none",
          )}
        >
          <button
            type="button"
            onClick={addStop}
            className="pointer-events-auto press w-full min-h-12 px-4 rounded-full bg-orbit-700 dark:bg-orbit-600 text-white t-body font-semibold shadow-[0_10px_24px_-10px_rgba(11,18,32,0.55)] inline-flex items-center justify-center gap-1.5"
          >
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
            Add a stop
          </button>
        </div>
      )}
      {importing && (!importing.docId || fromDoc) && <ImportFlow fromDoc={fromDoc} onClose={() => setImporting(null)} />}
    </>
  );
}

/**
 * The route drawing itself: the day's stops on a small drawn town (streets, a river), the dashed line drawn
 * from the first stop to the last, pins arriving one after another and the km between them.
 */
function RouteReplay({ focus }: { focus: number | null }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [run, setRun] = useState(0);
  const reduced = useReducedMotion();
  const now = useNow(60_000);
  const days = useMemo(() => trip.days.map((d) => sortStops(d.stops)), [trip.days]);
  const shownDays = focus !== null && days[focus - 1] ? [focus] : days.map((_, i) => i + 1);
  const all = shownDays.flatMap((n) => days[n - 1].filter((s) => s.coords).map((s) => ({ n, s })));
  const km = focus !== null ? dayRoute(days[focus - 1] ?? []) : null;
  const total = km ?? tripRoute(trip, sortStops);
  const stopCount = shownDays.reduce((c, n) => c + days[n - 1].length, 0);
  const heading = focus !== null ? `${dayDate(trip, focus).toLocaleDateString("en-US", { weekday: "long" })}'s route` : "The whole trip";
  // Legs whose km can't be right are left out of the total and counted as pins to check
  const suspect = km ? km.suspect : days.reduce((c, d) => c + dayRoute(d).suspect, 0);
  const meta = [`${stopCount} stop${stopCount === 1 ? "" : "s"}`, total.known ? `${total.estimated ? "≈ " : ""}${fmtKm(total.km)}` : ""].filter(Boolean).join(" · ");
  const head = (
    <PanelHead
      title={heading}
      meta={
        <>
          {meta}
          {suspect > 0 && (
            <>
              {" · "}
              <span className="text-gold-800 font-semibold">{pinsToCheck(suspect)}</span>
            </>
          )}
        </>
      }
    />
  );
  if (all.length < 2) return head;

  const W = 340;
  const H = 260;
  const pad = 46;
  const lats = all.map((p) => p.s.coords!.lat);
  const lngs = all.map((p) => p.s.coords!.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const span = Math.max(maxLat - minLat, (maxLng - minLng) * 0.9, 0.01);
  const k = Math.min((W - pad * 2) / span, (H - pad * 2) / span);
  const ox = (W - (maxLng - minLng) * k) / 2;
  const oy = (H - (maxLat - minLat) * k) / 2;
  const pt = (c: { lat: number; lng: number }) => [ox + (c.lng - minLng) * k, oy + (maxLat - c.lat) * k] as const;
  const one = shownDays.length === 1;
  const paths = shownDays
    .map((n) => {
      const pts = days[n - 1].filter((s) => s.coords).map((s) => pt(s.coords!));
      return { n, d: pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" "), count: pts.length };
    })
    .filter((p) => p.count > 1);
  // km between neighbouring stops, at the middle of each leg (one day only, so the map stays readable)
  const legLabels = one
    ? (() => {
        const ds = days[shownDays[0] - 1];
        const r = dayRoute(ds);
        return ds.slice(0, -1).flatMap((s, i) => {
          const nx = ds[i + 1];
          const leg = r.legs[i];
          if (!s.coords || !nx.coords || !leg || leg.km < 1 || leg.suspect) return [];
          const [x1, y1] = pt(s.coords);
          const [x2, y2] = pt(nx.coords);
          return [{ key: s.id, x: (x1 + x2) / 2, y: (y1 + y2) / 2, text: `${leg.estimated ? "≈" : ""}${fmtKm(leg.km)}` }];
        });
      })()
    : [];
  // The footer: during the trip, the next stop today; otherwise where the route starts and ends
  const today = tripPhase(trip, now);
  const todayStops = today.phase === "live" && one && shownDays[0] === today.day ? days[today.day - 1] : [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nextIdx = todayStops.findIndex((s) => !s.done && minutesOf(s.time) >= nowMin);
  const nextStop = nextIdx >= 0 ? todayStops[nextIdx] : undefined;
  const nextLeg = nextIdx > 0 ? dayRoute(todayStops).legs[nextIdx - 1] : null;
  const first = all[0];
  const last = all[all.length - 1];

  return (
    <>
      {head}
      <div className={cn("overflow-hidden", SOFT_CARD)}>
        <div className="relative">
          <svg key={run} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block text-hero dark:text-orbit-300" role="img" aria-label={`${heading}: ${all.length} stops joined by a dashed line`}>
            <rect width={W} height={H} fill="var(--color-well)" />
            <g stroke="var(--color-card)" strokeWidth={7} opacity={0.9}>
              {[30, 80, 130, 180, 230].map((y) => (
                <line key={`h${y}`} x1={0} y1={y} x2={W} y2={y} />
              ))}
              {[40, 100, 160, 220, 280].map((x) => (
                <line key={`v${x}`} x1={x} y1={0} x2={x} y2={H} />
              ))}
            </g>
            <rect x={250} y={40} width={44} height={70} rx={6} fill="var(--color-success-line)" opacity={0.45} />
            <rect x={110} y={150} width={56} height={46} rx={8} fill="var(--color-success-line)" opacity={0.45} />
            <path d="M18 0 C 28 70, 10 140, 34 260" stroke="var(--color-orbit-100)" strokeWidth={12} fill="none" strokeLinecap="round" />
            {paths.map((p) => (
              <path
                key={p.n}
                d={p.d}
                pathLength={1}
                fill="none"
                stroke={one ? "currentColor" : dayColor(p.n)}
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={reduced ? "" : "draw-line"}
              />
            ))}
            {one &&
              paths.map((p) => (
                <path key={`dash${p.n}`} d={p.d} fill="none" stroke="var(--color-well)" strokeWidth={2} strokeDasharray="5 7" strokeLinecap="round" opacity={0.9} />
              ))}
            {legLabels.map((l) => (
              <g key={l.key}>
                <rect x={l.x - l.text.length * 3.4 - 8} y={l.y - 11} width={l.text.length * 6.8 + 16} height={22} rx={11} fill="var(--color-card)" stroke="var(--color-orbit-100)" />
                <text x={l.x} y={l.y + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="currentColor">
                  {l.text}
                </text>
              </g>
            ))}
            <g className={reduced ? "" : "stagger"}>
              {all.map(({ s, n }, i) => {
                const [x, y] = pt(s.coords!);
                const label = shortName(stopPlace(s, en));
                const w = Math.min(label.length, 18) * 6.6 + 18;
                const lx = Math.max(4, Math.min(W - w - 4, x - w / 2));
                return (
                  <g key={s.id} style={{ ["--i" as string]: i + 3, transformOrigin: `${x}px ${y}px` }}>
                    <circle cx={x} cy={y} r={11} fill="var(--color-card)" />
                    <circle cx={x} cy={y} r={7} fill={one ? "currentColor" : dayColor(n)} />
                    {one && (
                      <>
                        <rect x={lx} y={y + 14} width={w} height={22} rx={11} fill="currentColor" />
                        <text x={lx + w / 2} y={y + 29} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--color-card)">
                          {label.length > 18 ? label.slice(0, 17) + "…" : label}
                        </text>
                      </>
                    )}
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
          <button
            type="button"
            onClick={() => setRun((r) => r + 1)}
            aria-label="Play the route again"
            className="press absolute top-1.5 right-1.5 w-11 h-11 rounded-full text-orbit-700 flex items-center justify-center before:absolute before:inset-1 before:rounded-full before:bg-card/95 before:shadow-lift before:content-[''] [&>svg]:relative"
          >
            <Icon name="rotate" className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 t-caption font-semibold">
          {nextStop ? (
            <>
              <span className="text-ink truncate">Next: {shortName(stopPlace(nextStop, en))}</span>
              {nextLeg && !nextLeg.suspect && <span className="text-muted shrink-0 tabular-nums">{nextLeg.estimated ? "≈ " : ""}{fmtKm(nextLeg.km)} away</span>}
            </>
          ) : (
            <span className="text-ink truncate">
              {shortName(stopPlace(first.s, en))} to {shortName(stopPlace(last.s, en))}
            </span>
          )}
        </div>
      </div>
    </>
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

/** Photos under the cover, picked by stop: a card for each stop that has photos, then the photos in a two-column wall */
function PhotosByStop() {
  const { trip, photos } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [ui, setUI] = useTripUI(trip.id);
  const stops = useMemo(() => trip.days.flatMap((d, i) => sortStops(d.stops).map((s) => ({ s, day: i + 1 }))), [trip.days]);
  const byStop = useMemo(() => {
    const m = new Map<string, Photo[]>();
    for (const p of photos) if (p.stopId) m.set(p.stopId, [...(m.get(p.stopId) ?? []), p]);
    return m;
  }, [photos]);
  const names = useMemo(() => new Map(stops.map(({ s }) => [s.id, shortName(stopPlace(s, en))])), [stops, en]);
  const withPhotos = stops.filter(({ s }) => byStop.has(s.id));
  const pick = ui.planPhotoStop && byStop.has(ui.planPhotoStop) ? ui.planPhotoStop : null;
  const shown = (pick ? byStop.get(pick)! : photos).slice().sort((a, b) => (b.takenAt ?? b.uploadedAt) - (a.takenAt ?? a.uploadedAt));
  const head = (
    <div>
      <h2 className="t-body font-bold text-ink">Trip photos</h2>
      <p className="t-caption text-muted tabular-nums">
        {photos.length
          ? `${photos.length} photo${photos.length === 1 ? "" : "s"}${withPhotos.length ? ` from ${withPhotos.length} place${withPhotos.length === 1 ? "" : "s"}` : ""}`
          : "Sorted by stop as the group adds them"}
      </p>
    </div>
  );

  if (!photos.length)
    return (
      <>
        {head}
        <div className={cn("p-6 text-center space-y-1.5", SOFT_CARD)}>
          <Icon name="image" className="w-7 h-7 mx-auto text-orbit-400" strokeWidth={1.6} />
          <p className="t-label font-semibold text-ink">No photos yet</p>
          <p className="t-caption text-muted">Photos the group adds are sorted by stop here.</p>
          <button type="button" onClick={() => switchTab(trip.id, "photos")} className="press mt-1 min-h-11 px-4 rounded-full bg-orbit-700 dark:bg-orbit-600 text-white t-label font-semibold">
            Add photos
          </button>
        </div>
      </>
    );

  return (
    <>
      {head}
      {/* The same place tiles and photo wall as the Photos tab (components/trip/photos/PlaceTiles) */}
      <PlaceTiles
        tiles={withPhotos.map(({ s }) => ({ key: s.id, label: names.get(s.id) ?? "", count: byStop.get(s.id)!.length, photo: byStop.get(s.id)![0] }))}
        total={photos.length}
        value={pick}
        onChange={(k) => setUI({ planPhotoStop: k })}
        className="-mt-1"
      />
      <PhotoMasonry
        key={pick ?? "all"}
        photos={shown.slice(0, 60)}
        onTap={(p) => {
          if (p.day) setUI({ photoDay: p.day });
          switchTab(trip.id, "photos");
        }}
        label={(p) => {
          const where = p.stopId ? names.get(p.stopId) : null;
          return p.caption || (where ? `Photo at ${where}, open in Photos` : "Open in Photos");
        }}
      />
      {shown.length > 60 && (
        <button type="button" onClick={() => switchTab(trip.id, "photos")} className="w-full min-h-11 t-label font-semibold text-orbit-700">
          See all {shown.length} in Photos
        </button>
      )}
      {photos.length > 0 && !withPhotos.length && <p className="t-caption text-muted text-center">These photos aren&apos;t matched to a stop yet. Orbit matches them by where and when they were taken.</p>}
    </>
  );
}

/** Notes under the cover: every stop's note as a card, day by day */
function NotesPanel() {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const notes = trip.days.flatMap((d, i) =>
    sortStops(d.stops)
      .filter((s) => s.note?.trim())
      .map((s) => ({ s, n: i + 1 })),
  );
  const head = <PanelHead title="Trip notes" meta={notes.length > 0 ? `${notes.length} note${notes.length === 1 ? "" : "s"}` : undefined} />;
  if (!notes.length)
    return (
      <>
        {head}
        <div className={cn("p-6 text-center space-y-1.5", SOFT_CARD)}>
          <Icon name="file" className="w-7 h-7 mx-auto text-orbit-400" strokeWidth={1.6} />
          <p className="t-label font-semibold text-ink">No notes yet</p>
          <p className="t-caption text-muted">Notes you add to a stop, like what to carry or a dress code, show up here.</p>
        </div>
      </>
    );
  return (
    <>
      {head}
      <div className="space-y-2.5 stagger">
        {notes.map(({ s, n }, i) => (
          <article key={s.id} className={cn("px-3.5 py-3", SOFT_CARD)} style={{ ["--i" as string]: i }}>
            <div className="flex items-center justify-between gap-2">
              <p className="t-caption font-medium text-muted">
                {dayDate(trip, n).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
              </p>
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-orbit-50 dark:bg-surface text-orbit-600 dark:text-orbit-300 t-caption font-semibold">Day {n}</span>
            </div>
            <h3 className="t-label font-semibold text-ink mt-1">{stopPlace(s, en)}</h3>
            <p className="t-caption text-muted mt-0.5 whitespace-pre-line">{stopNote(s, en)}</p>
          </article>
        ))}
      </div>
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
      <div ref={mapCard} className={cn("overflow-hidden scroll-mt-20", SOFT_CARD)}>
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

      <div className={cn("grid grid-cols-4 py-2.5", SOFT_CARD)}>
        {stats.map((s, i) => (
          <div key={s.lbl} className={cn("text-center", i > 0 && "border-l border-line/70")}>
            <p className="t-body font-bold tabular-nums text-ink">{s.val}</p>
            <p className="t-caption text-muted">{s.lbl}</p>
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
          className={cn("w-full min-h-16 text-left px-3.5 py-3 flex items-center gap-3 active:scale-[0.99] transition", SOFT_CARD)}
        >
          <span className="w-10 h-10 rounded-xl bg-orbit-50 dark:bg-surface text-orbit-700 dark:text-orbit-300 flex items-center justify-center shrink-0">
            <Icon name="video" className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block t-label font-semibold text-ink">Make a trip video</span>
            <span className="block t-caption text-muted">Your route, the drive and photos at each stop, for WhatsApp Status and Reels</span>
          </span>
          <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" />
        </button>
      )}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}

      <div className="space-y-2">
        <PanelHead title="Day by day" />
        {sortedDays.map((d, i) => {
          const n = i + 1;
          const r = dayRoute(d.stops);
          const bits = [r.known ? `${r.estimated ? "≈ " : ""}${fmtKm(r.km)}` : `${d.stops.length} stop${d.stops.length === 1 ? "" : "s"}`, d.stay ? dayStay(d, en) : ""].filter(Boolean).join(" · ");
          return (
            <div key={n} className={cn("flex items-stretch transition", SOFT_CARD, focus === n && "ring-2 ring-orbit-500")}>
              <button type="button" onClick={() => focusDay(n)} aria-label={`Show Day ${n} on the map`} className="flex-1 min-w-0 min-h-14 text-left pl-3.5 pr-2 py-2.5 flex items-center gap-3 rounded-l-[20px] hover:bg-well/50 transition">
                <span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: dayColor(n) }} />
                <span className="min-w-0 flex-1">
                  <span className="block t-label font-semibold text-ink truncate">
                    Day {n}
                    {n === today ? " · Today" : ""}
                    <span className="font-medium text-muted"> · {dayTitle(d, en)}</span>
                  </span>
                  <span className="block t-caption text-muted truncate">
                    {bits}
                    {r.suspect > 0 && <span className="font-semibold text-gold-800"> · {pinsToCheck(r.suspect)}</span>}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSchedule(n)}
                aria-label={`Open the Day ${n} schedule`}
                className="w-11 shrink-0 flex items-center justify-center text-muted hover:text-ink border-l border-line/70 rounded-r-[20px] hover:bg-well/50 transition"
              >
                <Icon name="chevronRight" className="w-4 h-4" />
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

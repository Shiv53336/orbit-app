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
import { shortPlace } from "./placeName";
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

  // Photos live only in the bottom bar's Photos section; a stale "photos" view falls back to the days
  const view: PlanView = ui.planView === "map" || ui.planView === "notes" ? ui.planView : "plan";
  const tabs: SlidingTab<PlanView>[] = [
    { key: "plan", label: "Days", icon: "calendar" },
    { key: "map", label: "Map", icon: "pin" },
    { key: "notes", label: "Notes", icon: "file" },
  ];
  // "Add a stop" belongs to the days list only, and only once there is a list: an empty plan has its own buttons
  const hasStops = trip.days.some((d) => d.stops.length > 0);
  const showDock = view === "plan" && hasStops;

  return (
    <>
      <TabBody bodyRef={body} className="trip-fold-scroller">
        <TripHeader title="Plan" variant="hero" />
        {/* pb: with the scroll area's own padding, the last card clears the dock (when it shows) and the bottom nav */}
        <div className={cn("relative z-20 -mt-8 rounded-t-[32px] bg-warmbg min-h-[60vh] px-4 pt-4", showDock ? "pb-16" : "pb-2")}>
          {/* The chip tabs stay pinned under the folded header bar (its height includes the status bar) */}
          <div ref={tabsRef} className="sticky z-20 -mx-4 px-4 py-2 -my-2 bg-warmbg top-[calc(var(--safe-t)+60px)] scroll-mt-[calc(var(--safe-t)+60px)]">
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
            {view === "notes" && <NotesPanel />}
          </div>
        </div>
      </TabBody>

      {showDock && (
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
 * Route playback: the day's stops on a small drawn town (streets, a river). Play draws the line from the
 * first stop to the last while a gold dot travels it and the view follows the dot; each stop drops its pin
 * as the dot reaches it, then the view pulls back to the whole day. It plays once by itself the first time
 * the Map opens; the Play button runs it again. Reduced motion: the whole route at once, no playback.
 */
const autoPlayed = new Set<string>();
const SPRING = "cubic-bezier(.3,1.4,.5,1)";

function RouteReplay({ focus }: { focus: number | null }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const reduced = useReducedMotion();
  const now = useNow(60_000);
  const [playing, setPlaying] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const lineRefs = useRef<(SVGPathElement | null)[]>([]);
  const pinRefs = useRef<(SVGGElement | null)[]>([]);
  const dotRef = useRef<SVGCircleElement>(null);
  const extrasRef = useRef<SVGGElement>(null);
  const nowName = useRef<HTMLSpanElement>(null);
  const nowKm = useRef<HTMLSpanElement>(null);
  const raf = useRef(0);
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

  const W = 340;
  const H = 260;
  const pad = 46;
  const one = shownDays.length === 1;
  const canPlay = all.length >= 2;
  const lats = all.map((p) => p.s.coords!.lat);
  const lngs = all.map((p) => p.s.coords!.lng);
  const [minLat, maxLat, minLng, maxLng] = canPlay ? [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)] : [0, 0, 0, 0];
  const span = Math.max(maxLat - minLat, (maxLng - minLng) * 0.9, 0.01);
  const k = Math.min((W - pad * 2) / span, (H - pad * 2) / span);
  const ox = (W - (maxLng - minLng) * k) / 2;
  const oy = (H - (maxLat - minLat) * k) / 2;
  const pt = (c: { lat: number; lng: number }) => [ox + (c.lng - minLng) * k, oy + (maxLat - c.lat) * k] as const;

  // The playback path: the shown days one after another, with where along it each stop sits and its km so far
  const track = useMemo(() => {
    const lines: { n: number; pts: (readonly [number, number])[]; len: number; from: number }[] = [];
    const stopsAt: { id: string; at: number; km: number; name: string }[] = [];
    const kmAt: { at: number; km: number }[] = [];
    let dist = 0;
    let kmSoFar = 0;
    for (const n of shownDays) {
      const ds = days[n - 1];
      const r = dayRoute(ds);
      const pts: (readonly [number, number])[] = [];
      const from = dist;
      let prev: readonly [number, number] | null = null;
      ds.forEach((s, i) => {
        if (i > 0) {
          const leg = r.legs[i - 1];
          if (leg && !leg.suspect) kmSoFar += leg.km;
        }
        if (!s.coords) return;
        const p = pt(s.coords);
        if (prev) dist += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        prev = p;
        pts.push(p);
        stopsAt.push({ id: s.id, at: dist, km: kmSoFar, name: shortPlace(stopPlace(s, en)) });
        kmAt.push({ at: dist, km: kmSoFar });
      });
      lines.push({ n, pts, len: dist - from, from });
    }
    return { lines, stopsAt, kmAt, length: dist };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, shownDays.join(","), en, k, ox, oy, minLat, minLng]);

  const pathOf = (pts: (readonly [number, number])[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  // km between neighbouring stops, at the middle of each leg (one day only, so the map stays readable)
  const legLabels = one && canPlay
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

  /** Puts everything in its final place: the whole route drawn, every pin, the full view */
  function settle() {
    cancelAnimationFrame(raf.current);
    svgRef.current?.setAttribute("viewBox", `0 0 ${W} ${H}`);
    lineRefs.current.forEach((el) => el && ((el.style.strokeDasharray = ""), (el.style.strokeDashoffset = "")));
    pinRefs.current.forEach((g) => g && (g.style.opacity = ""));
    if (extrasRef.current) extrasRef.current.style.opacity = "";
    const end = track.lines.at(-1)?.pts.at(-1);
    if (dotRef.current && end) {
      dotRef.current.setAttribute("cx", String(end[0]));
      dotRef.current.setAttribute("cy", String(end[1]));
    }
  }

  function pointAt(d: number): [number, number] {
    for (const l of track.lines) {
      if (d > l.from + l.len + 0.001 || l.pts.length < 2) continue;
      let left = Math.max(0, d - l.from);
      for (let i = 1; i < l.pts.length; i++) {
        const [ax, ay] = l.pts[i - 1];
        const [bx, by] = l.pts[i];
        const seg = Math.hypot(bx - ax, by - ay);
        if (left <= seg || i === l.pts.length - 1) {
          const f = seg ? Math.min(1, left / seg) : 1;
          return [ax + (bx - ax) * f, ay + (by - ay) * f];
        }
        left -= seg;
      }
    }
    const end = track.lines.at(-1)?.pts.at(-1) ?? [W / 2, H / 2];
    return [end[0], end[1]];
  }

  function play() {
    if (reduced || !canPlay) return settle();
    cancelAnimationFrame(raf.current);
    setPlaying(true);
    const svg = svgRef.current;
    const { lines, stopsAt, kmAt, length } = track;
    lines.forEach((l, i) => {
      const el = lineRefs.current[i];
      if (!el) return;
      el.style.strokeDasharray = `${l.len + 1} ${l.len + 1}`;
      el.style.strokeDashoffset = String(l.len + 1);
    });
    pinRefs.current.forEach((g) => g && (g.style.opacity = "0"));
    if (extrasRef.current) extrasRef.current.style.opacity = "0";
    const pop = (i: number) => {
      const g = pinRefs.current[i];
      if (!g) return;
      g.style.opacity = "1";
      g.animate?.([{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: 520, easing: SPRING });
      shownName = stopsAt[i].name;
    };
    let shownName = stopsAt[0].name;
    const zoom = 1.9;
    const vw = W / zoom;
    const vh = H / zoom;
    const start = pointAt(0);
    const cam = { x: start[0], y: start[1] };
    const view = (x: number, y: number, w: number, h: number) => svg?.setAttribute("viewBox", `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
    const clampX = (x: number) => Math.min(W - vw / 2, Math.max(vw / 2, x));
    const clampY = (y: number) => Math.min(H - vh / 2, Math.max(vh / 2, y));
    view(clampX(cam.x) - vw / 2, clampY(cam.y) - vh / 2, vw, vh);
    let next = 0;
    pop(next++);
    const dur = Math.min(7000, Math.max(3200, 1800 + 900 * stopsAt.length));
    const t0 = performance.now();
    const frame = (t: number) => {
      const kk = Math.min(1, (t - t0) / dur);
      const e = kk < 0.5 ? 2 * kk * kk : 1 - Math.pow(-2 * kk + 2, 2) / 2;
      const d = e * length;
      lines.forEach((l, i) => {
        const el = lineRefs.current[i];
        if (el) el.style.strokeDashoffset = String(l.len + 1 - Math.min(l.len + 1, Math.max(0, d - l.from)));
      });
      const [px, py] = pointAt(d);
      dotRef.current?.setAttribute("cx", px.toFixed(1));
      dotRef.current?.setAttribute("cy", py.toFixed(1));
      cam.x += (px - cam.x) * 0.08;
      cam.y += (py - cam.y) * 0.08;
      view(clampX(cam.x) - vw / 2, clampY(cam.y) - vh / 2, vw, vh);
      while (next < stopsAt.length && stopsAt[next].at <= d + 0.5) pop(next++);
      // km so far, between the stops' real road km
      let kmNow = kmAt.at(-1)?.km ?? 0;
      for (let i = 1; i < kmAt.length; i++) {
        if (d <= kmAt[i].at) {
          const a = kmAt[i - 1];
          const b = kmAt[i];
          kmNow = a.km + (b.km - a.km) * (b.at > a.at ? (d - a.at) / (b.at - a.at) : 1);
          break;
        }
      }
      if (nowKm.current) nowKm.current.textContent = fmtKm(Math.round(kmNow));
      if (nowName.current) nowName.current.textContent = shownName;
      if (kk < 1) raf.current = requestAnimationFrame(frame);
      else pullBack(clampX(cam.x) - vw / 2, clampY(cam.y) - vh / 2, vw, vh);
    };
    raf.current = requestAnimationFrame(frame);
    // The view eases back out to the whole route, then the km labels come back
    const pullBack = (x: number, y: number, w: number, h: number) => {
      const t1 = performance.now();
      const step = (t: number) => {
        const q = Math.min(1, (t - t1) / 1000);
        const e = 1 - Math.pow(1 - q, 3);
        view(x * (1 - e), y * (1 - e), w + (W - w) * e, h + (H - h) * e);
        if (q < 1) raf.current = requestAnimationFrame(step);
        else {
          settle();
          extrasRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
          setPlaying(false);
        }
      };
      raf.current = requestAnimationFrame(step);
    };
  }

  // The first time this trip's Map opens, it plays by itself
  const playKey = `${trip.id}:${focus ?? "all"}`;
  useEffect(() => {
    if (reduced || !canPlay || autoPlayed.has(playKey)) return;
    autoPlayed.add(playKey);
    const t = setTimeout(play, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playKey, reduced, canPlay]);
  // A new day picked mid-play: everything goes back to its place
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => {
    settle();
    setPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  if (!canPlay) return head;

  // The footer: during the trip, the next stop today; otherwise where the route starts and ends
  const today = tripPhase(trip, now);
  const todayStops = today.phase === "live" && one && shownDays[0] === today.day ? days[today.day - 1] : [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nextIdx = todayStops.findIndex((s) => !s.done && minutesOf(s.time) >= nowMin);
  const nextStop = nextIdx >= 0 ? todayStops[nextIdx] : undefined;
  const nextLeg = nextIdx > 0 ? dayRoute(todayStops).legs[nextIdx - 1] : null;
  const first = all[0];
  const last = all[all.length - 1];
  const end = track.lines.at(-1)?.pts.at(-1) ?? [0, 0];
  // Name pills (one day): under the pin, or above, right or left of it where that would cover another pill or pin.
  // A long name goes on two lines inside its pill, never cut with "…"
  const pins = all.map(({ s }) => pt(s.coords!));
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  const hits = (b: { x: number; y: number; w: number; h: number }, own: number) =>
    boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y) ||
    pins.some(([px, py], j) => j !== own && px + 11 > b.x && px - 11 < b.x + b.w && py + 11 > b.y && py - 11 < b.y + b.h);
  const labels = all.map(({ s }, i) => {
    const [x, y] = pins[i];
    const lines = labelLines(shortPlace(stopPlace(s, en)), 16);
    const w = Math.max(...lines.map((l) => l.length)) * 6.6 + 18;
    const h = 8 + lines.length * 14;
    const fit = (bx: number, by: number) => ({ x: Math.max(4, Math.min(W - w - 4, bx)), y: Math.max(4, Math.min(H - h - 4, by)), w, h });
    const tries = [fit(x - w / 2, y + 14), fit(x - w / 2, y - 14 - h), fit(x + 14, y - h / 2), fit(x - 14 - w, y - h / 2)];
    const box = tries.find((b) => !hits(b, i)) ?? tries[0];
    if (one) boxes.push(box);
    return { lines, w, h, lx: box.x, ly: box.y };
  });
  // A leg's km label only where it covers no name pill and no pin
  const legShown = legLabels.filter((l) => !hits({ x: l.x - l.text.length * 3.4 - 8, y: l.y - 11, w: l.text.length * 6.8 + 16, h: 22 }, -1));

  return (
    <>
      {head}
      <div className={cn("overflow-hidden", SOFT_CARD)}>
        <div className="relative">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block text-hero dark:text-orbit-300" role="img" aria-label={`${heading}: ${all.length} stops joined by a line`}>
            <rect x={-W} y={-H} width={W * 3} height={H * 3} fill="var(--color-well)" />
            <g stroke="var(--color-card)" strokeWidth={7} opacity={0.9}>
              {[30, 80, 130, 180, 230].map((y) => (
                <line key={`h${y}`} x1={-W} y1={y} x2={W * 2} y2={y} />
              ))}
              {[40, 100, 160, 220, 280].map((x) => (
                <line key={`v${x}`} x1={x} y1={-H} x2={x} y2={H * 2} />
              ))}
            </g>
            <rect x={250} y={40} width={44} height={70} rx={6} fill="var(--color-success-line)" opacity={0.45} />
            <rect x={110} y={150} width={56} height={46} rx={8} fill="var(--color-success-line)" opacity={0.45} />
            <path d="M18 0 C 28 70, 10 140, 34 260" stroke="var(--color-orbit-100)" strokeWidth={12} fill="none" strokeLinecap="round" />
            {track.lines.map((l, i) =>
              l.pts.length > 1 ? (
                <path
                  key={l.n}
                  ref={(el) => {
                    lineRefs.current[i] = el;
                  }}
                  d={pathOf(l.pts)}
                  fill="none"
                  stroke={one ? "currentColor" : dayColor(l.n)}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null,
            )}
            <g ref={extrasRef}>
              {one &&
                track.lines.map((l) =>
                  l.pts.length > 1 ? <path key={`dash${l.n}`} d={pathOf(l.pts)} fill="none" stroke="var(--color-well)" strokeWidth={2} strokeDasharray="5 7" strokeLinecap="round" opacity={0.9} /> : null,
                )}
              {legShown.map((l) => (
                <g key={l.key}>
                  <rect x={l.x - l.text.length * 3.4 - 8} y={l.y - 11} width={l.text.length * 6.8 + 16} height={22} rx={11} fill="var(--color-card)" stroke="var(--color-orbit-100)" />
                  <text x={l.x} y={l.y + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="currentColor">
                    {l.text}
                  </text>
                </g>
              ))}
            </g>
            {all.map(({ s, n }, i) => {
              const [x, y] = pt(s.coords!);
              const lab = labels[i];
              const { lines, w, h, lx, ly } = lab;
              return (
                <g
                  key={s.id}
                  ref={(el) => {
                    pinRefs.current[i] = el;
                  }}
                  style={{ transformOrigin: `${x}px ${y}px` }}
                >
                  <circle cx={x} cy={y} r={11} fill="var(--color-card)" />
                  <circle cx={x} cy={y} r={7} fill={one ? "currentColor" : dayColor(n)} />
                  {one && (
                    <>
                      <rect x={lx} y={ly} width={w} height={h} rx={11} fill="currentColor" />
                      <text x={lx + w / 2} y={ly + 15} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--color-card)">
                        {lines.map((l, k) => (
                          <tspan key={k} x={lx + w / 2} dy={k ? 14 : 0}>
                            {l}
                          </tspan>
                        ))}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
            <circle ref={dotRef} cx={end[0]} cy={end[1]} r={5} fill="var(--color-gold-400)" stroke="var(--color-card)" strokeWidth={2} />
          </svg>
          {!reduced && (
            <button
              type="button"
              onClick={play}
              aria-label={playing ? "Playing the route" : `Play ${focus !== null ? "the day's" : "the trip's"} route`}
              className="press absolute top-2 right-2 min-h-11 pl-3 pr-3.5 rounded-full bg-card/95 text-orbit-700 dark:text-orbit-300 shadow-lift t-caption font-bold inline-flex items-center gap-1.5"
            >
              <svg viewBox="0 0 12 12" className="w-3 h-3" aria-hidden="true">
                <path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l6.8-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5z" fill="currentColor" />
              </svg>
              {playing ? "Playing" : "Play"}
            </button>
          )}
        </div>
        <div className="px-3.5 py-2.5 min-h-11 flex items-center justify-between gap-3 t-caption font-semibold" aria-live="off">
          {playing ? (
            <>
              <span key="play-name" ref={nowName} className="min-w-0 text-ink" />
              <span key="play-km" ref={nowKm} className="text-muted shrink-0 tabular-nums" />
            </>
          ) : nextStop ? (
            <>
              <span key="next" className="min-w-0 text-ink text-pretty">Next: {shortPlace(stopPlace(nextStop, en))}</span>
              {nextLeg && !nextLeg.suspect && <span className="text-muted shrink-0 tabular-nums">{nextLeg.estimated ? "≈ " : ""}{fmtKm(nextLeg.km)} away</span>}
            </>
          ) : (
            <span key="ends" className="min-w-0 text-ink text-pretty">
              {shortPlace(stopPlace(first.s, en))} to {shortPlace(stopPlace(last.s, en))}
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
        points: d.stops.filter((s) => s.coords).map((s) => ({ name: shortPlace(stopPlace(s, en)), coords: s.coords!, photo: placePhotos[photoKey(stopPlace(s, true), s.coords!)] })),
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
        {stats.map((s, i) =>
          // The photo count opens the trip's Photos section, where photos live
          s.lbl === "photos" && photos.length > 0 ? (
            <button key={s.lbl} type="button" onClick={() => switchTab(trip.id, "photos")} aria-label={`${s.val} photos, open Photos`} className={cn("text-center min-h-11", i > 0 && "border-l border-line/70")}>
              <span className="block t-body font-bold tabular-nums text-orbit-700 dark:text-orbit-300">{s.val}</span>
              <span className="block t-caption text-muted">{s.lbl}</span>
            </button>
          ) : (
            <div key={s.lbl} className={cn("text-center", i > 0 && "border-l border-line/70")}>
              <p className="t-body font-bold tabular-nums text-ink">{s.val}</p>
              <p className="t-caption text-muted">{s.lbl}</p>
            </div>
          ),
        )}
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
                  <span className="block t-label font-semibold text-ink text-pretty [overflow-wrap:anywhere]">
                    Day {n}
                    {n === today ? " · Today" : ""}
                    <span className="font-medium text-muted"> · {dayTitle(d, en)}</span>
                  </span>
                  <span className="block t-caption text-muted">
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

/** A map label in lines of about `max` characters, split between words */
function labelLines(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + " " + w).length <= max) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines.length > 2 ? [lines[0], lines.slice(1).join(" ")] : lines;
}

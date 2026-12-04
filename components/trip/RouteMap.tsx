"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MLMap, Marker } from "maplibre-gl";
import { haversineKm } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import type { LatLng } from "@/lib/types";
import { cn } from "../ui/cn";

/** OpenFreeMap: free vector tiles, no API key. */
const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

type MapLibre = typeof import("maplibre-gl");
let mapLibre: Promise<MapLibre> | null = null;

/** MapLibre is served from /vendor (see scripts/copy-vendor.mjs) and loaded only when a map is shown. */
function loadMapLibre(): Promise<MapLibre> {
  if (!mapLibre) {
    const base = document.baseURI;
    mapLibre = import(/* webpackIgnore: true */ /* turbopackIgnore: true */ new URL("vendor/maplibre-gl.js", base).href).then((ml: MapLibre) => {
      ml.setWorkerUrl(new URL("vendor/maplibre-gl-worker.js", base).href);
      return ml;
    });
    mapLibre.catch(() => {
      mapLibre = null;
    });
  }
  return mapLibre;
}

export interface MapDay {
  day: number;
  color: string;
  points: { name: string; coords: LatLng }[];
  /** The drive along real roads where known (roads.ts), else straight hops */
  line?: LatLng[];
}

interface Pin {
  num: number;
  name: string;
  coords: LatLng;
  days: number[];
  color: string;
}

/** Number places across the trip; a place you come back to (night stay → next morning, home) keeps its number. */
function buildPins(days: MapDay[]): Pin[] {
  const pins: Pin[] = [];
  for (const d of days) {
    for (const p of d.points) {
      const same = pins.find((x) => haversineKm(x.coords, p.coords) < 3);
      if (same) {
        if (!same.days.includes(d.day)) same.days.push(d.day);
      } else pins.push({ num: pins.length + 1, name: p.name, coords: p.coords, days: [d.day], color: d.color });
    }
  }
  return pins;
}

export function RouteMap({ days, focus, onFocus, expanded }: { days: MapDay[]; focus: number | null; onFocus: (day: number | null) => void; expanded: boolean }) {
  const online = useOnline();
  const [mode, setMode] = useState<"loading" | "live" | "sketch">(online ? "loading" : "sketch");
  const pins = useMemo(() => buildPins(days), [days]);
  const hasPoints = pins.length > 0;

  useEffect(() => {
    if (!online) setMode("sketch");
    else setMode((m) => (m === "sketch" ? "loading" : m));
  }, [online]);

  if (!hasPoints) {
    return (
      <div className={cn("w-full flex flex-col items-center justify-center text-center p-5 bg-sky-50 transition-all duration-300", expanded ? "h-[470px]" : "h-[240px]")}>
        <p className="text-xs font-extrabold text-slate-700">No stops on the map yet</p>
        <p className="text-[11px] text-slate-500 mt-1 max-w-[240px]">Add a location to a stop (Schedule → edit stop → Find on map) and the route draws itself.</p>
      </div>
    );
  }

  return (
    <div className={cn("relative w-full bg-sky-50 transition-all duration-300", expanded ? "h-[470px]" : "h-[240px]")}>
      {mode !== "sketch" && <LiveMap days={days} pins={pins} focus={focus} onFocus={onFocus} expanded={expanded} onFail={() => setMode("sketch")} onReady={() => setMode("live")} />}
      {mode === "sketch" && <SketchMap days={days} pins={pins} focus={focus} onFocus={onFocus} />}
      {mode === "sketch" && (
        <span className="absolute top-2.5 left-2.5 z-10 px-2 py-1 rounded-lg bg-white/90 border border-slate-200 text-[9px] font-bold text-slate-500">
          {online ? "Route sketch • map tiles unavailable" : "Offline route • from saved stops"}
        </span>
      )}
      {mode === "loading" && <div className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-slate-400 pointer-events-none">Loading map…</div>}
    </div>
  );
}

function LiveMap({
  days,
  pins,
  focus,
  onFocus,
  expanded,
  onFail,
  onReady,
}: {
  days: MapDay[];
  pins: Pin[];
  focus: number | null;
  onFocus: (d: number | null) => void;
  expanded: boolean;
  onFail: () => void;
  onReady: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const lib = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const cb = useRef({ onFail, onReady, onFocus });
  cb.current = { onFail, onReady, onFocus };

  useEffect(() => {
    let cancelled = false;
    let loaded = false;
    const timer = setTimeout(() => !loaded && cb.current.onFail(), 12_000);
    (async () => {
      try {
        const ml = await loadMapLibre();
        if (cancelled || !el.current) return;
        lib.current = ml;
        const map = new ml.Map({ container: el.current, style: STYLE_URL, center: [78.4, 13], zoom: 4.5, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
        map.touchZoomRotate.disableRotation();
        mapRef.current = map;
        map.on("load", () => {
          loaded = true;
          clearTimeout(timer);
          if (cancelled) return;
          setReady(true);
          cb.current.onReady();
        });
        map.on("error", () => {
          if (!loaded) {
            clearTimeout(timer);
            cb.current.onFail();
          }
        });
      } catch {
        clearTimeout(timer);
        if (!cancelled) cb.current.onFail();
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      markers.current.forEach((m) => m.remove());
      markers.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Draw (and redraw on focus / data change)
  useEffect(() => {
    const map = mapRef.current;
    const ml = lib.current;
    if (!ready || !map || !ml) return;
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    for (const id of map.getStyle().layers.map((l) => l.id).filter((id) => id.startsWith("orbit-day-"))) map.removeLayer(id);
    for (const id of Object.keys(map.getStyle().sources).filter((id) => id.startsWith("orbit-day-"))) map.removeSource(id);

    const bounds = new ml.LngLatBounds();
    for (const d of days) {
      const coords = (d.line ?? d.points.map((p) => p.coords)).map((c) => [c.lng, c.lat] as [number, number]);
      const dim = focus !== null && focus !== d.day;
      if (focus === null || focus === d.day) coords.forEach((c) => bounds.extend(c));
      if (coords.length < 2) continue;
      const id = `orbit-day-${d.day}`;
      map.addSource(id, { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } } });
      map.addLayer({
        id,
        type: "line",
        source: id,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": d.color, "line-width": focus === d.day ? 4.5 : 3, "line-opacity": dim ? 0.2 : 0.9 },
      });
    }
    for (const p of pins) {
      const inFocus = focus === null || p.days.includes(focus);
      const node = document.createElement("button");
      node.type = "button";
      node.className = "orbit-pin";
      node.style.opacity = inFocus ? "1" : "0.3";
      node.setAttribute("aria-label", `${p.num}. ${p.name}`);
      const dot = document.createElement("span");
      dot.className = "orbit-pin-dot";
      dot.style.background = focus !== null && p.days.includes(focus) ? days.find((d) => d.day === focus)?.color ?? p.color : p.color;
      dot.textContent = String(p.num);
      node.appendChild(dot);
      if ((focus !== null && inFocus) || pins.length <= 6) {
        const label = document.createElement("span");
        label.className = "orbit-pin-label";
        label.textContent = p.name;
        node.appendChild(label);
      }
      node.addEventListener("click", (ev) => {
        ev.stopPropagation();
        cb.current.onFocus(p.days[0]);
      });
      markers.current.push(new ml.Marker({ element: node, anchor: "top", offset: [0, -11] }).setLngLat([p.coords.lng, p.coords.lat]).addTo(map));
    }
    // Room for the buttons (top) and pin labels (below each dot)
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: { top: 64, bottom: 44, left: 56, right: 56 }, maxZoom: 12, duration: 600 });
  }, [ready, days, pins, focus]);

  useEffect(() => {
    const t = setTimeout(() => mapRef.current?.resize(), 320);
    return () => clearTimeout(t);
  }, [expanded]);

  // MapLibre makes its container position:relative, so it gets its own full-size box.
  return (
    <div className="absolute inset-0">
      <div ref={el} className="w-full h-full" />
    </div>
  );
}

/** Offline / no-WebGL fallback: the route drawn from the saved coordinates. */
function SketchMap({ days, pins, focus, onFocus }: { days: MapDay[]; pins: Pin[]; focus: number | null; onFocus: (d: number | null) => void }) {
  const W = 360;
  const H = 240;
  const pad = 26;
  const visible = focus === null ? pins : pins.filter((p) => p.days.includes(focus));
  const pts = visible.length ? visible : pins;
  const lats = pts.map((p) => p.coords.lat);
  const lngs = pts.map((p) => p.coords.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const minX = Math.min(...lngs) * kx;
  const maxX = Math.max(...lngs) * kx;
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const span = Math.max(maxX - minX, maxY - minY, 0.02);
  const scale = Math.min((W - pad * 2) / Math.max(maxX - minX, span * 0.3), (H - pad * 2) / Math.max(maxY - minY, span * 0.3));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const proj = (c: LatLng) => [W / 2 + (c.lng * kx - cx) * scale, H / 2 - (c.lat - cy) * scale] as const;
  const showLabels = focus !== null || pins.length <= 6;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Route sketch">
      <defs>
        <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="#bae6fd" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#grid)" />
      {days.map((d) => {
        if (d.points.length < 2) return null;
        const dim = focus !== null && focus !== d.day;
        return (
          <polyline
            key={d.day}
            points={(d.line ?? d.points.map((p) => p.coords)).map((c) => proj(c).join(",")).join(" ")}
            fill="none"
            stroke={d.color}
            strokeWidth={focus === d.day ? 4 : 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={dim ? 0.18 : 0.9}
          />
        );
      })}
      {pins.map((p) => {
        const [x, y] = proj(p.coords);
        const inFocus = focus === null || p.days.includes(focus);
        return (
          <g key={p.num} transform={`translate(${x},${y})`} opacity={inFocus ? 1 : 0.3} className="cursor-pointer" onClick={() => onFocus(p.days[0])}>
            <circle r="9" fill={p.color} stroke="#fff" strokeWidth="2" />
            <text textAnchor="middle" dy="3.2" fontSize="8.5" fontWeight="800" fill="#fff">
              {p.num}
            </text>
            {showLabels && inFocus && (
              <g transform="translate(0,13)">
                <rect x={-p.name.length * 2.3 - 4} y="0" width={p.name.length * 4.6 + 8} height="12" rx="4" fill="rgba(15,23,42,0.88)" />
                <text textAnchor="middle" y="8.6" fontSize="7.5" fontWeight="700" fill="#fff">
                  {p.name}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

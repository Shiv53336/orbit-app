"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MLMap, Marker } from "maplibre-gl";
import { useOnline } from "@/lib/hooks";
import { PIN_PHOTO_PX, buildMarkers, pickPhotoMarkers, type MapDay, type Pin, type StopDot } from "@/lib/mapMarkers";
import type { PlacePhoto } from "@/lib/placePhoto";
import type { LatLng } from "@/lib/types";

export type { MapDay } from "@/lib/mapMarkers";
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

/** Show place names in English (the free tiles default to each country's own script). */
function applyEnglishLabels(map: MLMap) {
  try {
    for (const layer of map.getStyle().layers) {
      if (layer.type !== "symbol" || !map.getLayoutProperty(layer.id, "text-field")) continue;
      map.setLayoutProperty(layer.id, "text-field", ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]]);
    }
  } catch {
    // A style without these fields keeps its own labels.
  }
}

export function RouteMap({
  days,
  focus,
  onFocus,
  expanded,
  strip = false,
}: {
  days: MapDay[];
  focus: number | null;
  onFocus: (day: number | null) => void;
  expanded: boolean;
  /** The 160 px strip on the Plan: a picture of the route that follows the day in view, not a map to pan */
  strip?: boolean;
}) {
  const height = strip ? "h-[160px]" : expanded ? "h-[520px]" : "h-[300px]";
  const online = useOnline();
  const [mode, setMode] = useState<"loading" | "live" | "sketch">(online ? "loading" : "sketch");
  const { pins, dots } = useMemo(() => buildMarkers(days), [days]);
  const hasPoints = pins.length > 0;

  useEffect(() => {
    if (!online) setMode("sketch");
    else setMode((m) => (m === "sketch" ? "loading" : m));
  }, [online]);

  if (!hasPoints) {
    if (strip) return null;
    return (
      <div className={cn("w-full flex flex-col items-center justify-center text-center p-5 bg-well transition-all duration-300", height)}>
        <p className="t-label text-ink">No stops on the map yet</p>
        <p className="t-caption font-medium text-muted mt-1 max-w-[240px]">Add a location to a stop (Schedule → edit stop → Find on map) and the route draws itself.</p>
      </div>
    );
  }

  return (
    <div className={cn("relative w-full bg-well transition-all duration-300", height)}>
      {mode !== "sketch" && <LiveMap days={days} pins={pins} dots={dots} focus={focus} onFocus={onFocus} expanded={expanded} still={strip} onFail={() => setMode("sketch")} onReady={() => setMode("live")} />}
      {mode === "sketch" && <SketchMap days={days} pins={pins} dots={dots} focus={focus} onFocus={onFocus} />}
      {mode === "sketch" && (
        <span className="absolute bottom-2.5 left-2.5 z-10 px-2.5 py-1 rounded-lg bg-card/90 border border-line t-caption font-medium text-muted">
          {online ? "Route sketch · map tiles unavailable" : "Offline route · from saved stops"}
        </span>
      )}
      {mode === "loading" && <div className="absolute inset-0 flex items-center justify-center t-caption font-medium text-muted pointer-events-none">Loading map…</div>}
    </div>
  );
}

function LiveMap({
  days,
  pins,
  dots,
  focus,
  onFocus,
  expanded,
  still = false,
  onFail,
  onReady,
}: {
  days: MapDay[];
  pins: Pin[];
  dots: StopDot[];
  focus: number | null;
  onFocus: (d: number | null) => void;
  expanded: boolean;
  /** No panning or zooming (the strip on the Plan, where a drag scrolls the page) */
  still?: boolean;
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
        const map = new ml.Map({ container: el.current, style: STYLE_URL, center: [78.4, 13], zoom: 4.5, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, interactive: !still });
        map.touchZoomRotate.disableRotation();
        mapRef.current = map;
        map.on("load", () => {
          loaded = true;
          clearTimeout(timer);
          if (cancelled) return;
          applyEnglishLabels(map);
          // The compact credits start open and cover the map until it's moved: start them closed (the "i" opens them)
          el.current?.querySelectorAll(".maplibregl-compact-show").forEach((n) => n.classList.remove("maplibregl-compact-show"));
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
    // Markers that carry a photo, most important first: night stays, then the stops in between
    const withPhoto: { marker: Marker; node: HTMLElement; coords: LatLng; pin: boolean }[] = [];
    /** A round photo inside the marker. Hidden until `orbit-show-photo` is set; if it fails to load, the plain marker stays. */
    const addPhoto = (node: HTMLElement, photo: PlacePhoto, ring: string, badge?: string) => {
      const wrap = document.createElement("span");
      wrap.className = badge ? "orbit-pin-photo" : "orbit-pin-photo orbit-pin-photo-sm";
      wrap.style.borderColor = ring;
      const img = document.createElement("img");
      img.alt = "";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.src = photo.thumb;
      img.addEventListener("error", () => {
        node.dataset.photo = "broken";
        node.classList.remove("orbit-show-photo");
      });
      wrap.appendChild(img);
      if (badge) {
        const b = document.createElement("span");
        b.className = "orbit-pin-photo-num";
        b.style.background = ring;
        b.textContent = badge;
        wrap.appendChild(b);
      }
      node.prepend(wrap);
    };
    const dotMarkers: typeof withPhoto = [];
    for (const d of dots) {
      const inFocus = focus === null || focus === d.day;
      const node = document.createElement("button");
      node.type = "button";
      node.className = "orbit-pin";
      node.style.opacity = inFocus ? "1" : "0.3";
      node.setAttribute("aria-label", `Day ${d.day}: ${d.name}`);
      const dot = document.createElement("span");
      dot.className = "orbit-stop-dot";
      dot.style.color = d.color;
      node.appendChild(dot);
      node.addEventListener("click", (ev) => {
        ev.stopPropagation();
        cb.current.onFocus(d.day);
      });
      const marker = new ml.Marker({ element: node }).setLngLat([d.coords.lng, d.coords.lat]).addTo(map);
      markers.current.push(marker);
      if (d.photo && inFocus) {
        addPhoto(node, d.photo, d.color);
        dotMarkers.push({ marker, node, coords: d.coords, pin: false });
      }
      if (inFocus) bounds.extend([d.coords.lng, d.coords.lat]);
    }
    for (const p of pins) {
      const inFocus = focus === null || p.days.includes(focus);
      const color = focus !== null && p.days.includes(focus) ? days.find((d) => d.day === focus)?.color ?? p.color : p.color;
      const node = document.createElement("button");
      node.type = "button";
      node.className = "orbit-pin";
      node.style.opacity = inFocus ? "1" : "0.3";
      node.setAttribute("aria-label", `Day ${p.days.join(" and ")} night stay: ${p.name}`);
      const dot = document.createElement("span");
      dot.className = "orbit-pin-dot";
      dot.style.background = color;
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
      const marker = new ml.Marker({ element: node, anchor: "top", offset: [0, -12] }).setLngLat([p.coords.lng, p.coords.lat]).addTo(map);
      markers.current.push(marker);
      if (p.photo && inFocus) {
        addPhoto(node, p.photo, color, String(p.num));
        withPhoto.push({ marker, node, coords: p.coords, pin: true });
      }
    }
    withPhoto.push(...dotMarkers);
    // Photos that would overlap fall back to their plain marker until the map is zoomed in
    const declutter = () => {
      const live = withPhoto.filter((m) => m.node.dataset.photo !== "broken");
      const show = pickPhotoMarkers(live.map((m) => map.project([m.coords.lng, m.coords.lat])));
      live.forEach((m, i) => {
        m.node.classList.toggle("orbit-show-photo", show[i]);
        if (m.pin) m.marker.setOffset([0, show[i] ? -PIN_PHOTO_PX / 2 : -12]);
      });
    };
    declutter();
    map.on("moveend", declutter);
    map.on("zoomend", declutter);
    // Room for the buttons (top right) and pin labels (below each pin) — no more, so the route fills the box
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: { top: 60, bottom: 36, left: 36, right: 36 }, maxZoom: 12, duration: 600 });
    return () => {
      map.off("moveend", declutter);
      map.off("zoomend", declutter);
    };
  }, [ready, days, pins, dots, focus]);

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
function SketchMap({ days, pins, dots, focus, onFocus }: { days: MapDay[]; pins: Pin[]; dots: StopDot[]; focus: number | null; onFocus: (d: number | null) => void }) {
  const W = 360;
  const H = 300;
  const pad = 26;
  const visible =
    focus === null
      ? [...pins.map((p) => p.coords), ...dots.map((d) => d.coords)]
      : [...pins.filter((p) => p.days.includes(focus)).map((p) => p.coords), ...dots.filter((d) => d.day === focus).map((d) => d.coords)];
  const pts = visible.length ? visible : pins.map((p) => p.coords);
  const lats = pts.map((c) => c.lat);
  const lngs = pts.map((c) => c.lng);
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
          <path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="0.6" />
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
      {dots.map((d, i) => {
        const [x, y] = proj(d.coords);
        return (
          <circle
            key={`dot-${i}`}
            cx={x}
            cy={y}
            r="3.5"
            fill="#fff"
            stroke={d.color}
            strokeWidth="2"
            opacity={focus === null || focus === d.day ? 1 : 0.3}
            className="cursor-pointer"
            onClick={() => onFocus(d.day)}
          />
        );
      })}
      {pins.map((p) => {
        const [x, y] = proj(p.coords);
        const inFocus = focus === null || p.days.includes(focus);
        return (
          <g key={p.num} transform={`translate(${x},${y})`} opacity={inFocus ? 1 : 0.3} className="cursor-pointer" onClick={() => onFocus(p.days[0])}>
            <circle r="10" fill={p.color} stroke="#fff" strokeWidth="2" />
            <text textAnchor="middle" dy="3.6" fontSize="10" fontWeight="800" fill="#fff">
              {p.num}
            </text>
            {showLabels && inFocus && (
              <g transform="translate(0,13)">
                <rect x={-p.name.length * 2.75 - 5} y="0" width={p.name.length * 5.5 + 10} height="14" rx="4" fill="rgba(19,32,31,0.88)" />
                <text textAnchor="middle" y="10" fontSize="9" fontWeight="700" fill="#fff">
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

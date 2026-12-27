"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { Map as MLMap, Marker, ScaleControl } from "maplibre-gl";
import { useOnline } from "@/lib/hooks";
import type { SavedMap } from "@/lib/tripPack/mapSource";
import { useSavedMap } from "@/lib/tripPack/useSavedMap";
import { PIN_PHOTO_PX, buildMarkers, pickLabels, pickPhotoMarkers, scaleBar, type Box, type DayStop, type MapDay, type Pin, type StopDot } from "@/lib/mapMarkers";
import type { PlacePhoto } from "@/lib/placePhoto";
import type { MapExtras } from "@/lib/mapExtras";
import type { LatLng } from "@/lib/types";
import type { DistanceUnit } from "@/lib/units";

export type { MapDay } from "@/lib/mapMarkers";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { SketchOverlay, useMapOverlay } from "./mapOverlay";

/** OpenFreeMap: free vector tiles, no API key. */
export const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

export type MapLibre = typeof import("maplibre-gl");
let mapLibre: Promise<MapLibre> | null = null;

/** MapLibre is served from /vendor (see scripts/copy-vendor.mjs) and loaded only when a map is shown. */
export function loadMapLibre(): Promise<MapLibre> {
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
export function applyEnglishLabels(map: MLMap) {
  try {
    for (const layer of map.getStyle().layers) {
      if (layer.type !== "symbol" || !map.getLayoutProperty(layer.id, "text-field")) continue;
      map.setLayoutProperty(layer.id, "text-field", ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]]);
    }
  } catch {
    // A style without these fields keeps its own labels.
  }
}

/** The compact credits start open and cover the map until it's moved: start them closed (the "i" opens them). */
export function closeCredits(el: HTMLElement | null) {
  el?.querySelectorAll(".maplibregl-compact-show").forEach((n) => n.classList.remove("maplibregl-compact-show"));
}

export interface RouteMapProps {
  days: MapDay[];
  /** The picked day: its stops are numbered and named, the other days dimmed. Null: the whole trip. */
  focus: number | null;
  /** The stop whose card is open: its marker is ringed */
  selected: string | null;
  /** A marker was tapped (its stop and day), or the map itself (null) */
  onSelect: (stopId: string | null, day?: number) => void;
  /** km or miles on the distance scale */
  unit: DistanceUnit;
  /** Full screen: the zoom buttons sit at the top, where nothing else is */
  full?: boolean;
  /** With it, the map draws from the trip pack's saved map file when the online map can't be had */
  tripId?: string;
  /** What to show on top of the route: my dot, the meeting point, places near a stop, people (lib/mapExtras.ts) */
  extras?: MapExtras;
}

/** The trip's map. It fills the box it is put in: the real map when it loads, else the route drawn from saved stops. */
export function RouteMap({ days, focus, selected, onSelect, unit, full = false, tripId, extras }: RouteMapProps) {
  const online = useOnline();
  // The trip pack's map file, if this phone has one: drawn when there is no signal or the online map fails
  const saved = useSavedMap(tripId);
  const [netFailed, setNetFailed] = useState(false);
  const fromPack = !!saved && (!online || netFailed);
  const [mode, setMode] = useState<"loading" | "live" | "sketch">(online ? "loading" : "sketch");
  const { pins, dots, stops } = useMemo(() => buildMarkers(days, focus), [days, focus]);
  const hasPoints = days.some((d) => d.points.length > 0 || !!d.legs?.length) || !!extras?.marks?.length;

  useEffect(() => {
    if (!online && !saved) setMode("sketch");
    else setMode((m) => (m === "sketch" ? "loading" : m));
    if (online) setNetFailed(false);
  }, [online, saved]);

  if (!hasPoints) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-center p-5 bg-well">
        <p className="t-label text-ink">No stops on the map yet</p>
        <p className="t-label text-muted mt-1 max-w-[260px]">Open a stop in Days and set its map location. The route then draws itself.</p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-well">
      {mode !== "sketch" && (
        <LiveMap key={fromPack ? "pack" : "net"} saved={fromPack ? saved : null} days={days} pins={pins} dots={dots} stops={stops} focus={focus} selected={selected} unit={unit} full={full} extras={extras} onSelect={onSelect} onFail={() => (saved && !fromPack ? (setNetFailed(true), setMode("loading")) : setMode("sketch"))} onReady={() => setMode("live")} />
      )}
      {mode === "sketch" && <SketchMap days={days} pins={pins} dots={dots} stops={stops} focus={focus} selected={selected} unit={unit} extras={extras} onSelect={onSelect} />}
      {mode === "sketch" && (
        // Its own strip at the bottom: the sketch keeps the route clear of it
        <span className="absolute bottom-2.5 left-2.5 z-10 px-2.5 py-1 rounded-lg bg-card/90 border border-line t-label text-muted">
          {online ? "Route sketch · map tiles unavailable" : "Offline route · from saved stops"}
        </span>
      )}
      {mode === "live" && fromPack && <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-lg bg-card/90 border border-line t-label text-muted pointer-events-none">Saved map · no signal needed</span>}
      {mode === "loading" && <div className="absolute inset-0 flex items-center justify-center t-label text-muted pointer-events-none">Loading map…</div>}
    </div>
  );
}

interface Drawn {
  days: MapDay[];
  pins: Pin[];
  dots: StopDot[];
  stops: DayStop[];
  focus: number | null;
  selected: string | null;
  unit: DistanceUnit;
  extras?: MapExtras;
  onSelect: (stopId: string | null, day?: number) => void;
}

const rectOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

function LiveMap({ days, pins, dots, stops, focus, selected, unit, full, extras, onSelect, onFail, onReady, saved }: Drawn & { full: boolean; onFail: () => void; onReady: () => void; saved: SavedMap | null }) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const scale = useRef<ScaleControl | null>(null);
  const lib = useRef<MapLibre | null>(null);
  const fitted = useRef("");
  const [ready, setReady] = useState(false);
  const cb = useRef({ onFail, onReady, onSelect, selected });
  cb.current = { onFail, onReady, onSelect, selected };

  useEffect(() => {
    let cancelled = false;
    let loaded = false;
    const timer = setTimeout(() => !loaded && cb.current.onFail(), 12_000);
    (async () => {
      try {
        const ml = await loadMapLibre();
        if (cancelled || !el.current) return;
        lib.current = ml;
        const map = new ml.Map({ container: el.current, style: saved ? (saved.style(ml as never, { dark: document.documentElement.classList.contains("dark") }) as never) : STYLE_URL, center: [78.4, 13], zoom: 4.5, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
        map.touchZoomRotate.disableRotation();
        mapRef.current = map;
        map.on("load", () => {
          loaded = true;
          clearTimeout(timer);
          if (cancelled) return;
          applyEnglishLabels(map);
          closeCredits(el.current);
          scale.current = new ml.ScaleControl({ maxWidth: 90, unit: unit === "mi" ? "imperial" : "metric" });
          map.addControl(scale.current, "bottom-left");
          setReady(true);
          cb.current.onReady();
        });
        // A tap on the map itself puts the open card away
        map.on("click", () => cb.current.onSelect(null));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready) scale.current?.setUnit(unit === "mi" ? "imperial" : "metric");
  }, [ready, unit]);

  /** Rings the marker whose card is open */
  const markSelected = (id: string | null) => {
    for (const m of markers.current) {
      const node = m.getElement();
      node.classList.toggle("orbit-pin-on", !!id && (node.dataset.ids ?? "").split(" ").includes(id));
    }
  };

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
    const lngLat = (c: LatLng) => [c.lng, c.lat] as [number, number];
    for (const d of days) {
      const legs = d.legs ?? [{ line: d.line ?? d.points.map((p) => p.coords), dashed: false }];
      const dim = focus !== null && focus !== d.day;
      if (!dim) legs.forEach((l) => l.line.forEach((c) => bounds.extend(lngLat(c))));
      // Drives are a solid line; a flight, train, boat or walk is dashed (it follows no road)
      for (const dashed of [false, true]) {
        const lines = legs.filter((l) => l.dashed === dashed && l.line.length >= 2).map((l) => l.line.map(lngLat));
        if (!lines.length) continue;
        const id = `orbit-day-${d.day}${dashed ? "-dash" : ""}`;
        map.addSource(id, { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines } } });
        map.addLayer({
          id,
          type: "line",
          source: id,
          layout: { "line-join": "round", "line-cap": dashed ? "butt" : "round" },
          paint: { "line-color": d.color, "line-width": focus === d.day ? 4.5 : 3, "line-opacity": dim ? 0.2 : 0.9, ...(dashed ? { "line-dasharray": [1.6, 1.6] } : {}) },
        });
      }
    }
    // Markers that carry a photo, most important first: the picked day's stops or the night stays, then the dots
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
    /** A marker is a button: a tap opens its stop's card */
    const button = (ids: string[], day: number, label: string, dimmed: boolean) => {
      const node = document.createElement("button");
      node.type = "button";
      node.className = "orbit-pin";
      node.dataset.ids = ids.join(" ");
      node.style.opacity = dimmed ? "0.3" : "1";
      node.setAttribute("aria-label", label);
      node.addEventListener("click", (ev) => {
        ev.stopPropagation();
        cb.current.onSelect(ids[0], day);
      });
      return node;
    };
    const dotMarkers: typeof withPhoto = [];
    /** Markers that carry a name under them (a night stay on a short trip, every stop of the picked day) */
    const named: { node: HTMLElement; label: HTMLElement }[] = [];
    for (const d of dots) {
      const node = button([d.id], d.day, `Day ${d.day}: ${d.name}`, focus !== null);
      const dot = document.createElement("span");
      dot.className = "orbit-stop-dot";
      dot.style.color = d.color;
      node.appendChild(dot);
      const marker = new ml.Marker({ element: node }).setLngLat(lngLat(d.coords)).addTo(map);
      markers.current.push(marker);
      if (focus === null) {
        bounds.extend(lngLat(d.coords));
        if (d.photo) {
          addPhoto(node, d.photo, d.color);
          dotMarkers.push({ marker, node, coords: d.coords, pin: false });
        }
      }
    }
    for (const p of pins) {
      const node = button([p.id], p.days[0], `Day ${p.days.join(" and ")} night stay: ${p.name}`, focus !== null);
      const dot = document.createElement("span");
      dot.className = "orbit-pin-dot";
      dot.style.background = p.color;
      dot.textContent = String(p.num);
      node.appendChild(dot);
      if (focus === null && pins.length <= 6) {
        const label = document.createElement("span");
        label.className = "orbit-pin-label";
        label.textContent = p.name;
        node.appendChild(label);
        named.push({ node, label });
      }
      const marker = new ml.Marker({ element: node, anchor: "top", offset: [0, -12] }).setLngLat(lngLat(p.coords)).addTo(map);
      markers.current.push(marker);
      if (focus === null) {
        bounds.extend(lngLat(p.coords));
        if (p.photo) {
          addPhoto(node, p.photo, p.color, String(p.num));
          withPhoto.push({ marker, node, coords: p.coords, pin: true });
        }
      }
    }
    // The picked day: every stop numbered in visit order, with its name
    for (const s of stops) {
      const node = button(s.ids, s.day, `Stop ${s.nums.join(" and ")}: ${s.name}`, false);
      const dot = document.createElement("span");
      dot.className = "orbit-pin-dot orbit-pin-num";
      dot.style.background = s.color;
      dot.textContent = s.label;
      node.appendChild(dot);
      const label = document.createElement("span");
      label.className = "orbit-pin-label";
      label.textContent = s.name;
      node.appendChild(label);
      named.push({ node, label });
      const marker = new ml.Marker({ element: node, anchor: "top", offset: [0, -14] }).setLngLat(lngLat(s.coords)).addTo(map);
      markers.current.push(marker);
      bounds.extend(lngLat(s.coords));
      if (s.photo) {
        addPhoto(node, s.photo, s.color, s.label);
        withPhoto.push({ marker, node, coords: s.coords, pin: true });
      }
    }
    withPhoto.push(...dotMarkers);
    const declutter = () => {
      // Photos that would overlap fall back to their plain marker until the map is zoomed in
      const live = withPhoto.filter((m) => m.node.dataset.photo !== "broken");
      const show = pickPhotoMarkers(live.map((m) => map.project([m.coords.lng, m.coords.lat])));
      live.forEach((m, i) => {
        m.node.classList.toggle("orbit-show-photo", show[i]);
        if (m.pin) m.marker.setOffset([0, show[i] ? -PIN_PHOTO_PX / 2 : m.node.querySelector(".orbit-pin-num") ? -14 : -12]);
      });
      // A name that would cover another name or another stop's number waits until there is room; a tap still gives it
      if (named.length) {
        const heads = named.map(({ node }) => rectOf(node.querySelector(".orbit-show-photo .orbit-pin-photo") ?? node.querySelector(".orbit-pin-dot")!));
        const fits = pickLabels(named.map(({ label }) => rectOf(label)), heads);
        named.forEach(({ label }, i) => label.classList.toggle("orbit-pin-label-off", !fits[i]));
      }
    };
    declutter();
    map.on("moveend", declutter);
    map.on("zoomend", declutter);
    markSelected(cb.current.selected);
    // Fit the route once per view (a day picked, a stop moved), not each time a photo arrives: the person may have zoomed.
    // Room for the buttons (top and right) and the names under the pins, no more, so the route fills the box
    const view = `${focus}|${bounds.isEmpty() ? "" : bounds.toArray().flat().map((n) => n.toFixed(4)).join(",")}`;
    if (!bounds.isEmpty() && view !== fitted.current) {
      fitted.current = view;
      map.fitBounds(bounds, { padding: { top: 64, bottom: 48, left: 56, right: 64 }, maxZoom: 13, duration: 600 });
    }
    return () => {
      map.off("moveend", declutter);
      map.off("zoomend", declutter);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, days, pins, dots, stops, focus]);

  useMapOverlay(ready, mapRef, lib, extras);

  // The stop whose card opened: ring it, and bring it out from under the card if it sits there
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    markSelected(selected);
    if (!selected) return;
    const at = stops.find((s) => s.ids.includes(selected))?.coords ?? pins.find((p) => p.id === selected)?.coords ?? dots.find((d) => d.id === selected)?.coords;
    if (!at) return;
    const p = map.project([at.lng, at.lat]);
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    // ...or from under the zoom buttons in the top corner
    const underButtons = p.x > w - 84 && p.y < (full ? 130 : 190);
    if (underButtons || p.x < 24 || p.x > w - 24 || p.y < 60 || p.y > h - (full ? 240 : 40)) map.easeTo({ center: [at.lng, at.lat], offset: [0, -Math.min(60, h / 6)], duration: 350 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, ready]);

  const zoomBtn = "w-12 h-12 flex items-center justify-center text-ink hover:bg-well active:bg-well transition";
  // MapLibre makes its container position:relative, so it gets its own full-size box.
  return (
    <div className="absolute inset-0">
      <div ref={el} className="w-full h-full" />
      {ready && (
        <div className={cn("absolute right-2.5 z-10 flex flex-col rounded-2xl overflow-hidden bg-card/95 border border-line shadow-md divide-y divide-line", full ? "top-2.5" : "top-[68px]")}>
          <button type="button" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in" title="Zoom in" className={zoomBtn}>
            <Icon name="plus" className="w-5 h-5" strokeWidth={2.4} />
          </button>
          <button type="button" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out" title="Zoom out" className={zoomBtn}>
            <Icon name="minus" className="w-5 h-5" strokeWidth={2.4} />
          </button>
        </div>
      )}
    </div>
  );
}

/** The size of a box on screen, kept up to date, so the sketch is drawn in real pixels at any size (full screen too). */
function useBoxSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 360, h: 300 });
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const read = () => {
      const { width, height } = node.getBoundingClientRect();
      if (width > 0 && height > 0) setSize((s) => (Math.abs(s.w - width) < 1 && Math.abs(s.h - height) < 1 ? s : { w: width, h: height }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** A drawn marker that acts as a button: tap, Enter or Space. The tap doesn't also reach the map behind it. */
/** A pressable mark in the sketch: the keyboard focus shows as a round ring, not the browser's box around the name too. */
const HIT = "cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-current [&:focus-visible>circle:first-child]:stroke-2";

const press = (run: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: (e: MouseEvent) => {
    e.stopPropagation();
    run();
  },
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    run();
  },
});

/**
 * Offline / no-WebGL fallback: the route drawn from the saved coordinates on squared paper. No land, no roads,
 * no towns: only what the plan itself knows, with a distance scale. The label beside it says so.
 */
function SketchMap({ days, pins, dots, stops, focus, selected, unit, extras, onSelect }: Drawn) {
  const [box, { w: W, h: H }] = useBoxSize();
  // The bottom strip is kept free for the "map unavailable" label; the scale sits top left, clear of it at any width
  const pad = { t: 40, r: 40, b: 64, l: 40 };
  const visible = stops.length ? stops.map((s) => s.coords) : focus === null ? [...pins.map((p) => p.coords), ...dots.map((d) => d.coords)] : [];
  const over = [...(extras?.view?.points ?? []), ...(extras?.marks ?? []).map((m) => m.coords)];
  const track = days.filter((d) => focus !== null && d.day === focus).flatMap((d) => (d.legs ?? []).flatMap((l) => l.line));
  const pts = extras?.view?.points.length ? over : visible.length ? [...visible, ...track, ...over] : over.length ? over : [...pins.map((p) => p.coords), ...dots.map((d) => d.coords), ...days.flatMap((d) => d.points.map((p) => p.coords))];
  const lats = pts.map((c) => c.lat);
  const lngs = pts.map((c) => c.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const minX = Math.min(...lngs) * kx;
  const maxX = Math.max(...lngs) * kx;
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const span = Math.max(maxX - minX, maxY - minY, 0.02);
  const scale = Math.min((W - pad.l - pad.r) / Math.max(maxX - minX, span * 0.3), (H - pad.t - pad.b) / Math.max(maxY - minY, span * 0.3));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const midX = (pad.l + W - pad.r) / 2;
  const midY = (pad.t + H - pad.b) / 2;
  const proj = (c: LatLng) => [midX + (c.lng * kx - cx) * scale, midY - (c.lat - cy) * scale] as const;
  // One degree of latitude is about 111.32 km
  const bar = scaleBar(111.32 / scale, 90, unit);
  const nameW = (name: string) => name.length * 6.2 + 12;
  // A name near the edge slides sideways so it is never cut off
  const slide = (name: string, x: number) => Math.min(Math.max(x, nameW(name) / 2 + 4), Math.max(W - nameW(name) / 2 - 4, nameW(name) / 2 + 4)) - x;
  const stopAt = stops.map((s) => proj(s.coords));
  const stopNames = pickLabels(
    stops.map((s, i) => ({ x: stopAt[i][0] + slide(s.name, stopAt[i][0]) - nameW(s.name) / 2, y: stopAt[i][1] + 16, w: nameW(s.name), h: 16 })),
    stopAt.map(([x, y]) => ({ x: x - 13, y: y - 13, w: 26, h: 26 })),
  );
  const on = (ids: string[]) => !!selected && ids.includes(selected);
  const label = (name: string, dy: number, x: number) => (
    <g transform={`translate(${slide(name, x)},${dy})`}>
      <rect x={-nameW(name) / 2} y="0" width={nameW(name)} height="16" rx="4" fill="rgba(19,32,31,0.88)" />
      <text textAnchor="middle" y="11.5" fontSize="10" fontWeight="700" fill="#fff">
        {name}
      </text>
    </g>
  );

  return (
    <div ref={box} className="absolute inset-0 text-ink">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="group" aria-label="Route sketch drawn from the saved stops" onClick={() => onSelect(null)}>
        <defs>
          <pattern id="orbit-sketch-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#orbit-sketch-grid)" />
        {days.flatMap((d) => {
          const dim = focus !== null && focus !== d.day;
          const legs = d.legs ?? [{ line: d.line ?? d.points.map((p) => p.coords), dashed: false }];
          return legs
            .filter((l) => l.line.length >= 2)
            .map((l, i) => (
              <polyline
                key={`${d.day}-${i}`}
                points={l.line.map((c) => proj(c).join(",")).join(" ")}
                fill="none"
                stroke={d.color}
                strokeWidth={focus === d.day ? 4 : 2.6}
                strokeLinecap={l.dashed ? "butt" : "round"}
                strokeLinejoin="round"
                strokeDasharray={l.dashed ? "7 6" : undefined}
                opacity={dim ? 0.18 : 0.9}
              />
            ));
        })}
        {dots.map((d) => {
          const [x, y] = proj(d.coords);
          return (
            <g key={`dot-${d.id}`} transform={`translate(${x},${y})`} opacity={focus === null ? 1 : 0.3} className={HIT} aria-label={`Day ${d.day}: ${d.name}`} {...press(() => onSelect(d.id, d.day))}>
              <circle r="24" fill="transparent" />
              {on([d.id]) && <circle r="9" fill="none" stroke={d.color} strokeWidth="2" />}
              <circle r="4" fill="#fff" stroke={d.color} strokeWidth="2" />
            </g>
          );
        })}
        {pins.map((p) => {
          const [x, y] = proj(p.coords);
          return (
            <g key={`pin-${p.id}`} transform={`translate(${x},${y})`} opacity={focus === null ? 1 : 0.3} className={HIT} aria-label={`Day ${p.days.join(" and ")} night stay: ${p.name}`} {...press(() => onSelect(p.id, p.days[0]))}>
              <circle r="24" fill="transparent" />
              {on([p.id]) && <circle r="15" fill="none" stroke={p.color} strokeWidth="2.5" />}
              <circle r="11" fill={p.color} stroke="#fff" strokeWidth="2" />
              <text textAnchor="middle" dy="3.8" fontSize="11" fontWeight="800" fill="#fff">
                {p.num}
              </text>
              {focus === null && pins.length <= 6 && label(p.name, 14, x)}
            </g>
          );
        })}
        {stops.map((s, i) => {
          const [x, y] = stopAt[i];
          return (
            <g key={`stop-${s.ids[0]}`} transform={`translate(${x},${y})`} className={HIT} aria-label={`Stop ${s.nums.join(" and ")}: ${s.name}`} {...press(() => onSelect(s.ids[0], s.day))}>
              <circle r="24" fill="transparent" />
              {on(s.ids) && <circle r="17" fill="none" stroke={s.color} strokeWidth="2.5" />}
              <circle r="13" fill={s.color} stroke="#fff" strokeWidth="2" />
              <text textAnchor="middle" dy="4.2" fontSize={s.label.length > 2 ? 9 : 12} fontWeight="800" fill="#fff">
                {s.label}
              </text>
              {stopNames[i] && label(s.name, 16, x)}
            </g>
          );
        })}
        <SketchOverlay extras={extras} proj={proj} perMetre={scale / 111_320} />
        {bar && (
          <g transform="translate(12,26)" aria-label={`Scale: ${bar.label}`}>
            <path d={`M0 -5V0H${bar.px}V-5`} fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
            <text x={bar.px / 2} y="-7" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor" opacity="0.8">
              {bar.label}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

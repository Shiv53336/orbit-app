"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { GeoJSONSource, Map as MLMap, Marker } from "maplibre-gl";
import { ring, type MapExtras, type MapMark } from "@/lib/mapExtras";
import type { LatLng } from "@/lib/types";
import type { MapLibre } from "./RouteMap";

/**
 * Draws lib/mapExtras.ts on top of a map: on the live map with useMapOverlay, on the route sketch with
 * SketchOverlay. Kept apart from RouteMap, which draws the route and never touches these layers.
 */

const AREAS = "orbit-areas";
const FLAG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 21V4"/><path d="M6 4.5h11.5l-2.5 4 2.5 4H6"/></svg>';
const BUS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="13" rx="2.5"/><path d="M4 11h16M8 17v2.5M16 17v2.5"/></svg>';

/** The area's colour: the same words as the dots (globals.css .orbit-mark) */
const AREA_COLOR = { me: "#2563c9", here: "#1d6b4a", way: "#d9ad48", far: "#be123c", old: "#565d6b" } as const;

function markNode(m: MapMark): HTMLElement {
  const node = document.createElement("div");
  node.className = `orbit-mark orbit-mark-${m.kind}${m.tone ? ` orbit-tone-${m.tone}` : ""}`;
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", m.label);
  if (!m.rough) {
    const dot = document.createElement("span");
    dot.className = "orbit-mark-dot";
    if (m.kind === "meeting") dot.innerHTML = FLAG;
    else if (m.kind === "bus") dot.innerHTML = BUS;
    else dot.textContent = m.text ?? "";
    node.appendChild(dot);
  }
  if (m.name) {
    const name = document.createElement("span");
    name.className = "orbit-pin-label";
    name.textContent = m.name;
    node.appendChild(name);
  }
  return node;
}

export function useMapOverlay(ready: boolean, mapRef: RefObject<MLMap | null>, lib: RefObject<MapLibre | null>, extras: MapExtras | undefined) {
  const me = extras?.me ?? null;
  const marks = extras?.marks;
  const scrub = extras?.scrub ?? null;
  const view = extras?.view ?? null;

  // The areas a reading could be in: mine and other people's
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const areas: { tone: keyof typeof AREA_COLOR; c: LatLng; m: number }[] = [];
    if (me) areas.push({ tone: me.current ? "me" : "old", c: me.coords, m: me.accuracy });
    for (const m of marks ?? []) if (m.area) areas.push({ tone: m.tone ?? "old", c: m.coords, m: m.area });
    const data = { type: "FeatureCollection" as const, features: areas.map((a) => ({ type: "Feature" as const, properties: { color: AREA_COLOR[a.tone] }, geometry: { type: "Polygon" as const, coordinates: [ring(a.c, a.m)] } })) };
    const src = map.getSource(AREAS) as GeoJSONSource | undefined;
    if (src) src.setData(data);
    else if (areas.length) {
      map.addSource(AREAS, { type: "geojson", data });
      map.addLayer({ id: `${AREAS}-fill`, type: "fill", source: AREAS, paint: { "fill-color": ["get", "color"], "fill-opacity": 0.14 } });
      map.addLayer({ id: `${AREAS}-line`, type: "line", source: AREAS, paint: { "line-color": ["get", "color"], "line-opacity": 0.5, "line-width": 1 } });
    }
  }, [ready, mapRef, me, marks]);

  useEffect(() => {
    const map = mapRef.current;
    const ml = lib.current;
    if (!ready || !map || !ml || !marks?.length) return;
    const made: Marker[] = marks.map((m) => {
      const anchor = m.name && !m.rough ? "top" : "center";
      return new ml.Marker({ element: markNode(m), anchor, offset: m.name && !m.rough ? [0, m.kind === "meeting" ? -18 : -14] : [0, 0] }).setLngLat([m.coords.lng, m.coords.lat]).addTo(map);
    });
    return () => made.forEach((m) => m.remove());
  }, [ready, mapRef, lib, marks]);

  useEffect(() => {
    const map = mapRef.current;
    const ml = lib.current;
    if (!ready || !map || !ml || !me) return;
    const node = document.createElement("div");
    node.className = `orbit-me${me.current ? "" : " orbit-me-old"}`;
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", me.label);
    if (!me.rough) node.appendChild(Object.assign(document.createElement("span"), { className: "orbit-me-dot" }));
    if (me.age) node.appendChild(Object.assign(document.createElement("span"), { className: "orbit-pin-label", textContent: me.age }));
    const m = new ml.Marker({ element: node, anchor: me.age && !me.rough ? "top" : "center", offset: me.age && !me.rough ? [0, -9] : [0, 0] }).setLngLat([me.coords.lng, me.coords.lat]).addTo(map);
    return () => void m.remove();
  }, [ready, mapRef, lib, me]);

  // One marker that follows the finger on the height graph: moved, never remade
  const scrubber = useRef<Marker | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    const ml = lib.current;
    if (!ready || !map || !ml) return;
    if (!scrub) {
      scrubber.current?.remove();
      scrubber.current = null;
      return;
    }
    if (!scrubber.current) {
      const node = document.createElement("div");
      node.className = "orbit-scrub";
      node.setAttribute("aria-hidden", "true");
      scrubber.current = new ml.Marker({ element: node }).setLngLat([scrub.lng, scrub.lat]).addTo(map);
    } else scrubber.current.setLngLat([scrub.lng, scrub.lat]);
    if (!map.getBounds().contains([scrub.lng, scrub.lat])) map.easeTo({ center: [scrub.lng, scrub.lat], duration: 250 });
  }, [ready, mapRef, lib, scrub]);
  useEffect(
    () => () => {
      scrubber.current?.remove();
      scrubber.current = null;
    },
    [],
  );

  const viewKey = view?.points.length ? view.key : null;
  useEffect(() => {
    const map = mapRef.current;
    const ml = lib.current;
    if (!ready || !map || !ml || !view || !viewKey) return;
    const before = view.back ? { center: map.getCenter(), zoom: map.getZoom() } : null;
    const b = new ml.LngLatBounds();
    for (const p of view.points) b.extend([p.lng, p.lat]);
    const h = map.getContainer().clientHeight;
    // Never more than the map has: MapLibre does nothing at all when the padding does not fit
    const bottom = Math.min(view.bottom ?? 48, Math.max(48, h - 160));
    map.fitBounds(b, { padding: { top: 64, bottom: bottom + 16, left: 48, right: 72 }, maxZoom: 16, duration: 600 });
    return () => {
      if (before && mapRef.current === map) map.easeTo({ ...before, duration: 400 });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mapRef, lib, viewKey]);
}

/** The same marks on the route sketch, where there is no map to draw on. `perMetre` turns metres into pixels. */
export function SketchOverlay({ extras, proj, perMetre }: { extras?: MapExtras; proj: (c: LatLng) => readonly [number, number]; perMetre: number }) {
  if (!extras) return null;
  const { me, marks, scrub } = extras;
  const tone = { here: "fill-success", way: "fill-gold-500", far: "fill-danger", old: "fill-muted" } as const;
  return (
    <g>
      {(marks ?? []).map((m) => {
        const [x, y] = proj(m.coords);
        const fill = m.tone ? tone[m.tone] : m.kind === "near" ? "fill-navy" : "fill-gold-400";
        return (
          <g key={m.id} transform={`translate(${x},${y})`} role="img" aria-label={m.label} className="pointer-events-none">
            {m.area && <circle r={Math.max(6, m.area * perMetre)} className={fill} fillOpacity="0.14" />}
            {!m.rough && <circle r={m.kind === "meeting" ? 13 : 10} className={fill} stroke="#fff" strokeWidth="2" opacity={m.tone === "old" ? 0.7 : 1} />}
            {!m.rough && (m.text || m.kind === "meeting") && (
              <text textAnchor="middle" dy="3.8" fontSize="10" fontWeight="800" className={m.tone === "way" || (!m.tone && m.kind !== "near") ? "fill-navy" : "fill-white"}>
                {m.text ?? "M"}
              </text>
            )}
            {m.name && (
              <text textAnchor="middle" y="24" fontSize="10" fontWeight="700" fill="currentColor">
                {m.name}
              </text>
            )}
          </g>
        );
      })}
      {me && (
        <g transform={`translate(${proj(me.coords).join(",")})`} role="img" aria-label={me.label} className="pointer-events-none">
          <circle r={Math.max(9, me.accuracy * perMetre)} className={me.current ? "orbit-me-area" : "fill-muted"} fillOpacity="0.16" />
          {!me.rough && <circle r="7" className={me.current ? "orbit-me-area" : "fill-muted"} stroke="#fff" strokeWidth="2.5" />}
          {me.age && (
            <text textAnchor="middle" y="22" fontSize="10" fontWeight="700" fill="currentColor">
              {me.age}
            </text>
          )}
        </g>
      )}
      {scrub && <circle cx={proj(scrub)[0]} cy={proj(scrub)[1]} r="7" className="fill-gold-400" stroke="#fff" strokeWidth="2" />}
    </g>
  );
}

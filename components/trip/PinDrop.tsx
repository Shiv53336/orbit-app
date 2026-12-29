"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, Marker } from "maplibre-gl";
import { useOnline } from "@/lib/hooks";
import { pickLabels, type Box } from "@/lib/mapMarkers";
import { homeSpot } from "@/lib/pinName";
import { useSavedMap } from "@/lib/tripPack/useSavedMap";
import type { LatLng } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { CenterModal } from "../ui/Sheet";
import { STYLE_URL, applyEnglishLabels, closeCredits, loadMapLibre } from "./RouteMap";

/** Six decimals is about 10 cm: plenty for a pin, and short enough to read. */
export function roundPin(c: LatLng): LatLng {
  return { lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6 };
}

const phoneZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
};

const PIN_SVG =
  '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><path d="M24 46C24 46 9 30.5 9 19a15 15 0 0 1 30 0c0 11.500-15 27-15 27z" fill="#14213d" stroke="#fff" stroke-width="2.5"/><circle cx="24" cy="19" r="5.500" fill="#fff"/></svg>';

/**
 * Puts a stop's pin where the person says it is, for lodges, trailheads and camps the place search can't find:
 * tap the map to place the pin, or drag it. Nothing here reads the phone's location. Needs the map: online, or
 * from the trip pack's saved map when `tripId` is given. When neither loads it says so and gives another way.
 */
export function PinDrop({
  title,
  start,
  near,
  others = [],
  tripId,
  what = "the stop",
  otherWay = "You can still give its coordinates (lat, lng): on the stop's Edit page, More, in the Find box under On the map.",
  onPick,
  onClose,
}: {
  /** The stop's name */
  title: string;
  /** Where the pin is now, if it has one */
  start: LatLng | null;
  /** With no pin yet: where to open the map (the last pinned stop before it) */
  near: LatLng | null;
  /** The day's other pins, for bearings */
  others?: { name: string; coords: LatLng }[];
  /** With it, the trip's saved map stands in when the online map can't be had, as on the trip's own map */
  tripId?: string;
  /** What the pin is for: "Tap the map where the stop is" */
  what?: string;
  /** What to do when no map loads */
  otherWay?: string;
  onPick: (coords: LatLng) => void;
  onClose: () => void;
}) {
  const online = useOnline();
  const unit = useDistanceUnit();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [at, setAt] = useState<LatLng | null>(start);
  const saved = useSavedMap(tripId);
  const [netFailed, setNetFailed] = useState(false);
  const fromPack = !!saved && (!online || netFailed);
  const can = online || !!saved;
  const [state, setState] = useState<"loading" | "ready" | "failed">(can ? "loading" : "failed");
  const pinned = useRef(start);
  pinned.current = at;
  /** Which names of the other stops have room, worked out again when the pin or the map moves */
  const tidy = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (at) requestAnimationFrame(() => tidy.current?.());
  }, [at]);

  useEffect(() => {
    if (!can) return setState("failed");
    setState("loading");
    let cancelled = false;
    let loaded = false;
    let pin: Marker | null = null;
    const fail = () => !cancelled && (saved && !fromPack ? setNetFailed(true) : setState("failed"));
    const timer = setTimeout(() => !loaded && fail(), 12_000);
    (async () => {
      try {
        const ml = await loadMapLibre();
        if (cancelled || !el.current) return;
        const here = pinned.current;
        const home = here || near ? null : homeSpot(phoneZone());
        const centre = here ?? near ?? home?.at;
        const map = new ml.Map({
          container: el.current,
          style: fromPack && saved ? (saved.style(ml as never, { dark: document.documentElement.classList.contains("dark") }) as never) : STYLE_URL,
          center: centre ? [centre.lng, centre.lat] : [15, 20],
          zoom: here ? 14 : near ? 10 : (home?.zoom ?? 0.6),
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
        });
        map.touchZoomRotate.disableRotation();
        mapRef.current = map;
        const place = (c: LatLng) => {
          if (!pin) {
            const node = document.createElement("div");
            node.className = "orbit-drop-pin";
            node.innerHTML = PIN_SVG;
            pin = new ml.Marker({ element: node, draggable: true, anchor: "bottom" }).setLngLat([c.lng, c.lat]).addTo(map);
            pin.on("dragend", () => {
              const p = pin!.getLngLat();
              setAt(roundPin({ lat: p.lat, lng: p.lng }));
            });
          } else pin.setLngLat([c.lng, c.lat]);
        };
        map.on("load", () => {
          loaded = true;
          clearTimeout(timer);
          if (cancelled) return;
          applyEnglishLabels(map);
          closeCredits(el.current);
          map.addControl(new ml.ScaleControl({ maxWidth: 80, unit: unit === "mi" ? "imperial" : "metric" }), "bottom-left");
          const names: { dot: HTMLElement; label: HTMLElement }[] = [];
          for (const o of others) {
            const node = document.createElement("div");
            node.className = "orbit-pin";
            node.style.pointerEvents = "none";
            const dot = document.createElement("span");
            dot.className = "orbit-stop-dot";
            dot.style.color = "#14213d";
            const label = document.createElement("span");
            label.className = "orbit-pin-label";
            label.textContent = o.name;
            node.append(dot, label);
            names.push({ dot, label });
            new ml.Marker({ element: node, anchor: "top", offset: [0, -5] }).setLngLat([o.coords.lng, o.coords.lat]).addTo(map);
          }
          if (here) place(here);
          // In one old town the names would lie on each other: one that has no room waits until the map is zoomed in, and
          // its dot stays. A name never covers the pin that is being placed either.
          const rectOf = (e: Element): Box => {
            const r = e.getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height };
          };
          const declutter = () => {
            const mine = el.current?.querySelector(".orbit-drop-pin");
            const blocked = [...names.map((n) => rectOf(n.dot)), ...(mine ? [rectOf(mine)] : [])];
            const fits = pickLabels(names.map((n) => rectOf(n.label)), blocked);
            names.forEach((n, i) => n.label.classList.toggle("orbit-pin-label-off", !fits[i]));
          };
          tidy.current = declutter;
          declutter();
          map.on("moveend", declutter);
          setState("ready");
        });
        map.on("click", (e) => {
          const c = roundPin({ lat: e.lngLat.lat, lng: e.lngLat.lng });
          place(c);
          setAt(c);
        });
        map.on("error", () => {
          if (loaded) return;
          clearTimeout(timer);
          fail();
        });
      } catch {
        clearTimeout(timer);
        fail();
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      tidy.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, fromPack]);

  const zoomBtn = "w-12 h-12 flex items-center justify-center text-ink hover:bg-well active:bg-well transition";
  return (
    <CenterModal open onClose={onClose} label={`Pin for ${title}`}>
      <div className="p-4 pb-3">
        <h2 className="t-title font-bold text-ink">{start ? "Move the pin" : "Place the pin"}</h2>
        <p className="t-label text-muted mt-0.5 line-clamp-2 [overflow-wrap:anywhere]">{title}</p>
      </div>
      {state === "failed" && (
        <p className="mx-4 mb-1 p-3 rounded-xl bg-gold-50 t-label font-semibold text-gold-800">
          {online ? "The map isn't loading right now." : "You're offline, so the map can't load."} {otherWay}
        </p>
      )}
      {/* The box stays while the map can't be had: signal, or a saved map, may still arrive */}
        <div className={state === "failed" ? "hidden" : "relative h-[340px] bg-well"}>
          <div className="absolute inset-0">
            <div ref={el} className="w-full h-full" />
          </div>
          {state === "loading" && <div className="absolute inset-0 flex items-center justify-center t-label text-muted pointer-events-none">Loading map…</div>}
          {state === "ready" && fromPack && <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-lg bg-card/90 border border-line t-label text-muted pointer-events-none">Saved map · no signal needed</span>}
          {state === "ready" && (
            <div className="absolute right-2.5 top-2.5 z-10 flex flex-col rounded-2xl overflow-hidden bg-card/95 border border-line shadow-md divide-y divide-line">
              <button type="button" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in" title="Zoom in" className={zoomBtn}>
                <Icon name="plus" className="w-5 h-5" strokeWidth={2.4} />
              </button>
              <button type="button" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out" title="Zoom out" className={zoomBtn}>
                <Icon name="minus" className="w-5 h-5" strokeWidth={2.4} />
              </button>
            </div>
          )}
        </div>
      <div className="p-4 pt-3 space-y-3">
        {state !== "failed" && (
          <p className="t-label text-muted" aria-live="polite">
            {at ? (
              <>
                Pin at <span className="font-semibold text-ink tabular-nums">{at.lat.toFixed(5)}, {at.lng.toFixed(5)}</span>. Drag it, or tap the map, to move it.
              </>
            ) : (
              `Tap the map where ${what} is. Zoom in first to place it well.`
            )}
          </p>
        )}
        <div className="flex gap-2.5">
          <Button variant="secondary" size="md" className="flex-1 min-h-12" onClick={onClose}>
            {state === "failed" ? "Close" : "Cancel"}
          </Button>
          {state !== "failed" && (
            <Button variant="primary" size="md" className="flex-1 min-h-12" disabled={!at || (!!start && at.lat === start.lat && at.lng === start.lng)} onClick={() => at && onPick(at)}>
              Use this spot
            </Button>
          )}
        </div>
      </div>
    </CenterModal>
  );
}

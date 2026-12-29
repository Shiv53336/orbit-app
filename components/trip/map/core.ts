"use client";

import { useSyncExternalStore } from "react";
import type { Map as MLMap, MapOptions } from "maplibre-gl";
import type { Camera } from "@/lib/mapCamera";
import { MAX_ZOOM, MIN_ZOOM } from "@/lib/mapCamera";
import { MAP_SOURCE, SIGN, onlineStyle, roadSign } from "@/lib/mapStyle";
import { MAP_TILES, attachMapReader } from "@/lib/mapTiles";
import { THEME_CHANGED } from "@/lib/storage";
import type { SavedMap } from "@/lib/tripPack/mapSource";

/** What every live map of the app shares: loading the map kit, Orbit's own look, and a map that can't lean or turn. */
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

/** Orbit is in dark mode: the map follows, also while it is open */
export function useDark(): boolean {
  return useSyncExternalStore(
    (tell) => {
      window.addEventListener(THEME_CHANGED, tell);
      return () => window.removeEventListener(THEME_CHANGED, tell);
    },
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}

/** The map's look: the trip pack's saved map, or the online one */
export const styleFor = (ml: MapLibre, saved: SavedMap | null, dark: boolean) => (saved ? saved.style(ml as never, { dark }) : onlineStyle({ dark, tiles: MAP_TILES })) as unknown as NonNullable<MapOptions["style"]>;

/** The plate behind road numbers belongs to the look: put on again with every new one */
export function addSign(map: MLMap, dark: boolean) {
  const { image, options } = roadSign(dark);
  if (!map.hasImage(SIGN)) map.addImage(SIGN, image, options);
}

/** A flat map with north at the top, in `el`. Its credit, scale and buttons are the app's own. */
export function startMap(ml: MapLibre, el: HTMLElement, { saved, dark, camera }: { saved: SavedMap | null; dark: boolean; camera: Camera }): MLMap {
  attachMapReader(ml as never);
  const map = new ml.Map({
    container: el,
    style: styleFor(ml, saved, dark),
    center: [camera.center.lng, camera.center.lat],
    zoom: camera.zoom,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    fadeDuration: 150,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  return map;
}

/** Asks again for the pieces that did not come. `failed`: their numbers, as the error events told them. */
export function askAgain(map: MLMap, failed: Map<string, { z: number; x: number; y: number }>) {
  const list = [...failed.values()];
  failed.clear();
  try {
    if (list.length && map.getSource(MAP_SOURCE)) map.refreshTiles(MAP_SOURCE, list);
  } catch {
    /* the map is on its way out */
  }
}

"use client";

import { useEffect, useState } from "react";
import type { SavedMap } from "./mapSource";
import { loadPack } from "./records";

const PACK_CHANGED = "orbit:pack-changed";

/**
 * The trip's saved map, if this phone has one that passed its check; null otherwise (and while looking).
 * This is the map screen's only door into the trip pack:
 *
 *   const saved = useSavedMap(tripId);
 *   new ml.Map({ style: saved ? saved.style(ml, { dark }) : STYLE_URL, ... })
 *
 * The record is a small localStorage read; the pack reader itself (about 15 KB) is only loaded when
 * there is a saved map to read.
 */
export function useSavedMap(tripId: string | undefined): SavedMap | null {
  const [map, setMap] = useState<SavedMap | null>(null);
  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    const look = async () => {
      const rec = loadPack(tripId);
      if (!rec?.map || rec.state.parts.map.status !== "saved") return alive && setMap(null);
      try {
        const [{ mapFileName, openSavedMap, readMapInfo }, { packFiles }] = await Promise.all([import("./mapSource"), import("./store")]);
        const info = await readMapInfo(packFiles(), mapFileName(tripId));
        if (alive) setMap((old) => (old?.tripId === tripId && old.maxZoom === info.maxZoom && old.bounds.join() === info.bounds.join() ? old : openSavedMap(packFiles(), tripId, info)));
      } catch {
        if (alive) setMap(null); // the file is gone or unreadable: the map falls back as before
      }
    };
    void look();
    window.addEventListener(PACK_CHANGED, look);
    return () => {
      alive = false;
      window.removeEventListener(PACK_CHANGED, look);
    };
  }, [tripId]);
  return tripId && map?.tripId === tripId ? map : null;
}

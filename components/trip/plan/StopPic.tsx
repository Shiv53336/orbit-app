"use client";

import { useMemo, useState } from "react";
import { useBlobUrl, useOnline } from "@/lib/hooks";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { stopIcon } from "@/lib/planWords";
import { stopPlace } from "@/lib/planText";
import type { Photo, Stop } from "@/lib/types";
import { usePlacePhotos } from "@/lib/usePlacePhotos";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/** Photos for stops that have a pin, looked up as the map does (same names, same answers kept on the phone). */
export function useStopPhotos(stops: Stop[]): (s: Stop) => PlacePhoto | null {
  const online = useOnline();
  const places = useMemo(() => stops.filter((s) => s.coords).map((s) => ({ name: stopPlace(s, true), coords: s.coords! })), [stops]);
  const found = usePlacePhotos(places, online);
  return (s) => (s.coords ? (found[photoKey(stopPlace(s, true), s.coords)] ?? null) : null);
}

/** For each stop, the first photo the group took there: it stands in when the place itself has no photo. */
export function ownPhotos(photos: Photo[]): Map<string, string> {
  const out = new Map<string, string>();
  const at = (p: Photo) => p.takenAt ?? p.uploadedAt;
  for (const p of [...photos].sort((a, b) => at(a) - at(b))) if (p.stopId && p.thumbKey && !out.has(p.stopId)) out.set(p.stopId, p.thumbKey);
  return out;
}

/** A stop's picture: its place, else the group's own photo of it, else a plain drawing of what it is. */
export function StopPic({ stop, photo, own, className }: { stop: Pick<Stop, "place" | "placeEn">; photo: PlacePhoto | null; own?: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const web = photo && broken !== photo.thumb ? photo.thumb : null;
  const mine = useBlobUrl(web ? null : own);
  const src = web ?? mine;
  return (
    <span className={cn("pl-pic", className)} aria-hidden>
      <Icon name={stopIcon(stop)} strokeWidth={1.8} />
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" draggable={false} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => web && setBroken(web)} />
      )}
    </span>
  );
}

/** The two-line grip and the arrows of the Plan: the shared set has none like them */
export function LineIcon({ name, className }: { name: "grip" | "up" | "down"; className?: string }) {
  const d = { grip: "M5 9h14M5 15h14", up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6" }[name];
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

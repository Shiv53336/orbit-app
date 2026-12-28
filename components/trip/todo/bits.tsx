"use client";

import { useMemo, type ReactNode } from "react";
import { useOnline } from "@/lib/hooks";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { stopPlace } from "@/lib/planText";
import type { StopAt } from "@/lib/soon";
import { usePlacePhotos, type PhotoPlace } from "@/lib/usePlacePhotos";
import { Img } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/** The small pieces of the To-do and Vault sheets: rows, choices and switches. Their looks are in todo.css. */

/**
 * A photo of the place each stop is at, from Wikipedia like the pins on the map, so a list of bookings shows
 * where each one is for. `shown` is who took them, for the "Photo credits" line.
 */
export function useStopPhotos(ids: (string | null)[], stops: Map<string, StopAt>): { of: (stopId: string | null) => PlacePhoto | undefined; shown: PlacePhoto[] } {
  const online = useOnline();
  const sig = [...new Set(ids.filter(Boolean))].join("|");
  const places = useMemo(
    () =>
      sig.split("|").flatMap((id): (PhotoPlace & { id: string })[] => {
        const s = stops.get(id)?.stop;
        return s?.coords ? [{ id, name: stopPlace(s, true), coords: s.coords }] : [];
      }),
    [sig, stops],
  );
  const found = usePlacePhotos(places, online);
  return useMemo(() => {
    const byStop = new Map(places.map((p) => [p.id, found[photoKey(p.name, p.coords)]]));
    const seen = new Set<string>();
    return {
      of: (stopId) => (stopId ? byStop.get(stopId) : undefined),
      shown: [...byStop.values()].filter((p): p is PlacePhoto => !!p && !seen.has(p.source) && !!seen.add(p.source)),
    };
  }, [places, found]);
}

/** The picture beside a booking: its place, else what kind of booking it is. */
export function Pic({ photo, icon }: { photo?: PlacePhoto; icon: IconName }) {
  return (
    <span className="td-pic" aria-hidden>
      <Icon name={icon} className="w-6 h-6" strokeWidth={1.8} />
      {photo && <Img sources={[photo.thumb]} />}
    </span>
  );
}

export function SheetLine({ icon, label, sub, red, onClick }: { icon: IconName; label: ReactNode; sub?: ReactNode; red?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("td-o", red && "td-o-red")}>
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      <span>
        {label}
        {sub && <small>{sub}</small>}
      </span>
    </button>
  );
}

export function SwitchLine({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="td-sw">
      <span>{label}</span>
      <i aria-hidden />
    </button>
  );
}

/** One of a few, as buttons side by side. The chosen one is navy. */
export function Choice<T extends string>({ label, options, value, onChange, two }: { label: string; options: { key: T; label: ReactNode }[]; value: T | null; onChange: (v: T) => void; two?: boolean }) {
  return (
    <div role="group" aria-label={label} className={cn("td-lc", two && "td-lc-2")}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={o.key === value} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

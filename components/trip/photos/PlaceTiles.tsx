"use client";

import { useBlobUrl } from "@/lib/hooks";
import type { Photo } from "@/lib/types";
import { Icon } from "../../ui/Icon";

/** A photo in a small square: the strip of photos without a day, a place, a sheet's heading. */
export function PhotoThumb({ photo }: { photo: Photo }) {
  const url = useBlobUrl(photo.thumbKey);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={photo.caption || ""} draggable={false} className="w-full h-full object-cover" /> : null;
}

export interface PlaceTile {
  /** The stop id the tile filters by */
  key: string;
  /** Short place name (shortPlace); it wraps to two lines and is never cut with "…" */
  label: string;
  count: number;
  /** Its day, or day and time, when another tile has the same name */
  when?: string;
  /** The photo shown on the tile */
  photo?: Photo;
}

/** A row of small tiles: "Every place" first, then one per stop with its first photo, name and count. `value` null = every place. */
export function PlaceTiles({ tiles, total, value, onChange, label = "Photos by place" }: { tiles: PlaceTile[]; total: number; value: string | null; onChange: (key: string | null) => void; label?: string }) {
  return (
    <div className="ph-tiles" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(null)} aria-pressed={value === null} aria-label={`Every place, ${total} photo${total === 1 ? "" : "s"}`} className="ph-tile ph-tile-all">
        <span className="ph-tile-pic">
          <Icon name="map" className="w-[22px] h-[22px]" strokeWidth={1.9} />
        </span>
        <span>
          <b>Every place</b>
          {total}
        </span>
      </button>
      {tiles.map((t) => {
        const on = value === t.key;
        return (
          <button key={t.key} type="button" onClick={() => onChange(on ? null : t.key)} aria-pressed={on} aria-label={`${t.label}${t.when ? `, ${t.when}` : ""}, ${t.count} photo${t.count === 1 ? "" : "s"}`} className="ph-tile">
            <span className="ph-tile-pic">{t.photo && <PhotoThumb photo={t.photo} />}</span>
            <span>
              <b>{t.label}</b>
              {t.when && <small>{t.when}</small>}
              {t.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}




"use client";

import type { ReactNode } from "react";
import { useBlobUrl } from "@/lib/hooks";
import type { Photo } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/**
 * The photo look shared by the Photos tab and the Photos panel on the Plan:
 * small place tiles to filter by stop, and a two-column masonry wall.
 * Kept plain on purpose, so both screens can use them as they are.
 */

export function PhotoThumb({ photo }: { photo: Photo }) {
  const url = useBlobUrl(photo.thumbKey);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={photo.caption || ""} draggable={false} className="w-full h-full object-cover" /> : <div className="w-full h-full bg-well animate-pulse motion-reduce:animate-none" />;
}

/** Three stacked sheets: "every place" on the All tile */
function LayersIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 12.5 9 5 9-5" />
      <path d="m3 16.5 9 5 9-5" />
    </svg>
  );
}

export interface PlaceTile {
  /** The stop id (or any key) the tile filters by */
  key: string;
  /** Short place name (shortPlace); it wraps to two lines and is never cut with "…" */
  label: string;
  count: number;
  /** The photo shown on the tile */
  photo?: Photo;
}

/**
 * A row of small tiles: navy "All" with the total first, then one tile per place with
 * its first photo, name and count. `value` null = All.
 */
export function PlaceTiles({
  tiles,
  total,
  value,
  onChange,
  label = "Photos by place",
  className,
}: {
  tiles: PlaceTile[];
  total: number;
  value: string | null;
  onChange: (key: string | null) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-stretch gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 py-1.5", className)} role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-pressed={value === null}
        aria-label={`All places, ${total} photo${total === 1 ? "" : "s"}`}
        className={cn(
          "press shrink-0 w-20 min-h-[84px] rounded-2xl bg-hero dark:bg-orbit-600 text-white flex flex-col items-center justify-center gap-0.5 outline-2 outline-offset-2",
          value === null ? "outline outline-gold-400" : "outline-transparent",
        )}
      >
        <LayersIcon className="w-[18px] h-[18px] mb-0.5" />
        <span className="t-caption font-bold">All</span>
        <span className="t-caption text-hero-muted">{total}</span>
      </button>
      {tiles.map((t) => {
        const on = value === t.key;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => onChange(on ? null : t.key)}
            aria-pressed={on}
            aria-label={`${t.label}, ${t.count} photo${t.count === 1 ? "" : "s"}`}
            className={cn(
              "press shrink-0 w-[96px] min-h-[84px] rounded-2xl bg-card overflow-hidden text-center shadow-xs outline-2 outline-offset-2 flex flex-col",
              on ? "outline outline-orbit-700 dark:outline-gold-400" : "outline-transparent",
            )}
          >
            <span className="block shrink-0 h-11 overflow-hidden bg-well">{t.photo && <PhotoThumb photo={t.photo} />}</span>
            {/* Two lines when the name needs them, never cut: the row's tiles all grow to the tallest */}
            <span className="flex-1 flex flex-col justify-center px-1.5 pt-1 pb-1.5">
              <span className="block t-caption font-semibold text-ink leading-tight text-balance [overflow-wrap:anywhere]">{t.label}</span>
              <span className="block t-caption text-muted tabular-nums">{t.count}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Height over width for the wall, kept between a wide 4:3 and a tall 3:4-ish so no tile gets silly. */
export function tileRatio(p: Pick<Photo, "width" | "height">): number {
  const r = p.width > 0 && p.height > 0 ? p.height / p.width : 1;
  return Math.min(1.4, Math.max(0.72, r));
}

/** Splits photos into two columns, each photo going to the shorter column, so the wall stays even. */
export function masonryColumns<T extends Pick<Photo, "width" | "height">>(items: T[]): [T[], T[]] {
  const cols: [T[], T[]] = [[], []];
  const h = [0, 0];
  for (const p of items) {
    const c = h[0] <= h[1] + 0.01 ? 0 : 1;
    cols[c].push(p);
    h[c] += tileRatio(p);
  }
  return cols;
}

/** The heart on a liked photo: filled when you liked it, with the count when more than one person did. */
export function LikeBadge({ count, mine, className }: { count: number; mine?: boolean; className?: string }) {
  if (count <= 0) return null;
  return (
    <span className={cn("h-7 min-w-7 px-1.5 rounded-full bg-card/90 backdrop-blur-sm text-danger-solid shadow-xs t-caption font-semibold inline-flex items-center justify-center gap-0.5", className)} aria-hidden>
      <Icon name="heart" className={cn("w-3.5 h-3.5", mine && "fill-current")} strokeWidth={2.4} />
      {count > 1 && <span className="text-ink">{count}</span>}
    </span>
  );
}

/**
 * Two-column wall of photos with rounded corners and small gaps. Each photo is a button;
 * `overlay` draws on top of a tile (hearts, ticks), `selected` marks tiles in select mode
 * (return undefined when not selecting).
 */
export function PhotoMasonry({
  photos,
  onTap,
  label,
  overlay,
  selected,
  className,
}: {
  photos: Photo[];
  onTap: (p: Photo) => void;
  label: (p: Photo) => string;
  overlay?: (p: Photo) => ReactNode;
  selected?: (p: Photo) => boolean | undefined;
  className?: string;
}) {
  const cols = masonryColumns(photos);
  let n = 0;
  return (
    <div className={cn("grid grid-cols-2 gap-2 items-start", className)}>
      {cols.map((col, ci) => (
        <div key={ci} className="flex flex-col gap-2 stagger">
          {col.map((p) => {
            const sel = selected?.(p);
            const i = n++;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onTap(p)}
                data-photo-id={p.id}
                aria-pressed={sel}
                aria-label={label(p)}
                className={cn(
                  "press relative w-full rounded-2xl overflow-hidden bg-well transition-[transform,box-shadow] duration-200 motion-reduce:transition-none",
                  sel && "scale-[0.96] ring-2 ring-orbit-600 ring-offset-2 ring-offset-warmbg",
                )}
                style={{ aspectRatio: `1 / ${tileRatio(p)}`, ["--i" as string]: Math.min(i, 12) }}
              >
                <PhotoThumb photo={p} />
                {overlay?.(p)}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The place on a tile in a few words (see ../placeName) */
export { shortPlace } from "../placeName";

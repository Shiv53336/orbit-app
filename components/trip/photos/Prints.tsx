"use client";

import { Fragment, memo, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { layPrints, printRatio, printTilt } from "@/lib/album";
import type { Photo } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import { LazyPhoto } from "./LazyPhoto";

/** What a photo looks like wherever it can be tapped. Plain values, so an unchanged photo is not drawn again. */
export interface PrintLook {
  /** Spoken name: what it shows, where, and how many loved it */
  label: string;
  caption: string;
  loves: number;
  /** In select mode: picked or not. Undefined outside it */
  picked?: boolean;
  /** The heart that shows for a moment after a double tap */
  burst?: boolean;
}

export function Loves({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="ph-lv">
      <Icon name="heart" strokeWidth={1.9} />
      {n}
    </span>
  );
}

/** Hebrew and Arabic, the scripts of South and South-East Asia, Tibetan */
const TALL_SCRIPT = /[\u0590-\u08ff\u0900-\u109f\u1780-\u17ff]/;

function Marks({ look }: { look: PrintLook }) {
  return (
    <>
      {look.picked !== undefined && (
        <span className="ph-tick">
          <Icon name="check" className="w-4 h-4" strokeWidth={3} />
        </span>
      )}
      {look.burst && (
        <span className="ph-burst animate-pop motion-reduce:animate-none">
          <Icon name="heart" />
        </span>
      )}
    </>
  );
}

/**
 * One print taped to the page. `land`: it was added just now, as the first, second... of a few, and it drops onto the
 * page and develops. The tilt comes from the photo's id (lib/album.ts), so it lies the same way every time.
 */
const Print = memo(function Print({ photo, wide, top, sharp, land, onTap, ...look }: { photo: Photo; wide: boolean; /** The first of a ranking: across the whole page, a tall one too */ top?: boolean; sharp: boolean; land?: number; onTap: (p: Photo) => void } & PrintLook) {
  const box = useRef<HTMLButtonElement>(null);
  const pic = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (land === undefined || reducedMotion() || !box.current?.animate) return;
    box.current.animate(
      [
        { transform: "translateY(-60px) scale(1.12)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 420, delay: 120 + land * 160, easing: "cubic-bezier(.3,.9,.3,1)", fill: "backwards" },
    );
    pic.current?.firstElementChild?.animate([{ opacity: 0.05 }, { opacity: 0.2, offset: 0.3 }, { opacity: 1 }], { duration: 2000, delay: 200 + land * 160, fill: "backwards" });
    // Once, when it first shows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ratio = printRatio(photo);
  const { tilt, tape } = printTilt(photo.id, wide);
  return (
    <button
      ref={box}
      type="button"
      onClick={() => onTap(photo)}
      aria-label={look.label}
      aria-pressed={look.picked}
      className={cn("ph-print", wide && "ph-print-wide", wide && ratio < (top ? 0.7 : 0.95) && "ph-print-tall")}
      style={{ "--a": ratio, "--r": `${tilt}deg`, "--t": `${tape}deg` } as CSSProperties}
    >
      <span ref={pic} data-photo-id={photo.id} className="ph-pic">
        <LazyPhoto photo={photo} wide={wide} sharp={sharp} />
        <Marks look={look} />
      </span>
      <span className="ph-cap">
        {/* Two lines at most; all of it is one tap away. Scripts with signs over and under the letters need the lines further apart */}
        {look.caption && (
          <span className={cn("pp-hand", TALL_SCRIPT.test(look.caption) && "ph-cap-tall")}>
            <span>{look.caption}</span>
          </span>
        )}
        <Loves n={look.loves} />
      </span>
    </button>
  );
});

/** Prints on a page, two across, wide ones in a row of their own. */
export function PrintPage({ photos, upTo, look, onTap, sharp, land, ranked, className }: { photos: Photo[]; /** Only the first so many, laid out as they will be with the rest */ upTo?: number; look: (p: Photo) => PrintLook; onTap: (p: Photo) => void; /** Wide prints may fetch the bigger copy */ sharp: boolean; land?: (p: Photo) => number | undefined; /** The order is the point (Loved): the first goes across the page and the rest two by two, whatever their shape */ ranked?: boolean; className?: string }) {
  const spots = ranked ? photos.map((photo, i) => ({ photo, wide: i === 0 })) : layPrints(photos);
  return (
    <div className={cn("ph-page", className)}>
      {spots.slice(0, upTo).map(({ photo, wide }) => (
        <Print key={photo.id} photo={photo} wide={wide} top={ranked && wide} sharp={sharp} land={land?.(photo)} onTap={onTap} {...look(photo)} />
      ))}
    </div>
  );
}

/** The order the prints stand in on the page: swiping through the photos follows it. */
export const printOrder = (photos: Photo[]): string[] => layPrints(photos).map((s) => s.photo.id);

const Cell = memo(function Cell({ photo, onTap, ...look }: { photo: Photo; onTap: (p: Photo) => void } & PrintLook) {
  return (
    <button type="button" onClick={() => onTap(photo)} data-photo-id={photo.id} aria-label={look.label} aria-pressed={look.picked} className="ph-cell">
      <LazyPhoto photo={photo} />
      <Marks look={look} />
      <Loves n={look.loves} />
    </button>
  );
});

/** Every photo in small squares, three across. */
export function PhotoGrid({ photos, look, onTap }: { photos: Photo[]; look: (p: Photo) => PrintLook; onTap: (p: Photo) => void }) {
  return (
    <div className="ph-grid">
      {photos.map((p) => (
        <Cell key={p.id} photo={p} onTap={onTap} {...look(p)} />
      ))}
    </div>
  );
}

/** The date block over a day's prints, and how many there are; tapping that saves them all. */
export function DayHead({ weekday, date, title, count, side }: { weekday: string; date: number; title: string; count: number; side: ReactNode }) {
  return (
    <div className="ph-day">
      <span className="ph-date">
        {weekday}
        <b>{date}</b>
      </span>
      <h2>
        {/* "Nagpur → Chandrapur": an arrow goes with the place it points to, never on a line of its own */}
        {title.split(/ (?=[→➔➜] )/).map((part, i) => (
          <Fragment key={i}>
            {i > 0 && " "}
            <span className="ph-leg">{part}</span>
          </Fragment>
        ))}
        <span className="sr-only">
          , {count} {count === 1 ? "photo" : "photos"}
        </span>
      </h2>
      {side}
    </div>
  );
}

/** Two empty prints, where the first photos will go. */
export function GhostPrints() {
  return (
    <div className="ph-page ph-ghost" aria-hidden>
      {[
        { r: -1.6, t: -4 },
        { r: 1.8, t: 4 },
      ].map((x) => (
        <div key={x.r} className="ph-print" style={{ "--a": 1, "--r": `${x.r}deg`, "--t": `${x.t}deg` } as CSSProperties}>
          <span className="ph-pic">
            <span className="ph-gone">
              <Icon name="image" strokeWidth={1.9} />
            </span>
          </span>
          <span className="ph-cap" />
        </div>
      ))}
    </div>
  );
}

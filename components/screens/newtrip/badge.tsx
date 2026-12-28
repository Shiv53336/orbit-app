"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COVER_PRESETS, renderCoverPreset, type CoverPreset } from "@/lib/cover-presets";
import { useBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { squareCover } from "@/lib/image";
import { formatBytes } from "@/lib/money";
import { creditLine, type PlacePhoto } from "@/lib/placePhoto";
import { repo } from "@/lib/repo";
import { BADGE_COLOR_CLASS } from "@/lib/theme";
import { BADGE_COLORS, BADGE_ICONS, type BadgeColor, type BadgeIcon, type Photo, type TripBadge, type TripTheme } from "@/lib/types";
import { widePhoto } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import { toastError } from "../../ui/Toast";
import { BADGE_ICON_META, BadgeGlyph } from "../../ui/TripBadge";
import { cn } from "../../ui/cn";

/** `cover.source` when the cover is the photo Orbit found for the place */
const PLACE_COVER = "place";

const COLOR_THEME: Record<BadgeColor, TripTheme> = { indigo: "orbit", amber: "sunset", emerald: "forest", sky: "ocean", rose: "blossom", violet: "orbit" };
export const themeOf = (color: BadgeColor): TripTheme => COLOR_THEME[color];

interface Cover {
  blob: Blob;
  url: string;
  /** Where it came from: the place, the phone, a preset's id or one of the trip's photos */
  source: string;
  /** The place's photo it was made from: whoever took it is named */
  photo: PlacePhoto | null;
}

/** What somebody chose for the cover, without the addresses the browser made for it: this can be kept and put back */
export interface BadgeChoice {
  /** The place's photo no longer takes over */
  chose: boolean;
  tab: "icon" | "photo";
  icon: BadgeIcon;
  color: BadgeColor;
  cover: Omit<Cover, "url"> | null;
}

export type BadgeDraft = ReturnType<typeof useBadgeDraft>;

/**
 * A trip's cover while it is being chosen: an icon on a colour, or a square photo made small on this phone.
 * A new trip takes the photo of its place by itself (`auto`), until the person picks something; a trip that
 * exists is only offered it.
 */
export function useBadgeDraft({ start, icon: firstIcon, color: firstColor, place, auto, before }: { start: TripBadge | null; icon?: BadgeIcon; color?: BadgeColor; place: PlacePhoto | null; auto: boolean; /** What was chosen before New trip was closed */ before?: BadgeChoice | null }) {
  const current = start?.kind === "photo" ? start : null;
  const [tab, setTab] = useState<"icon" | "photo">(before?.tab ?? (current ? "photo" : "icon"));
  const [icon, setIcon] = useState<BadgeIcon>(before ? before.icon : start?.kind === "icon" ? start.icon : (firstIcon ?? "compass"));
  const [color, setColor] = useState<BadgeColor>(before ? before.color : start?.kind === "icon" ? start.color : (firstColor ?? "indigo"));
  const [cover, setCover] = useState<Cover | null>(null);
  /** The person has picked something themselves: the place's photo no longer takes over */
  const [chose, setChose] = useState(before?.chose ?? false);
  /** The place's photo, made square and ready. Outside state too, so "Create trip" can use it even if it lands while saving */
  const [found, setFound] = useState<{ photo: PlacePhoto; blob: Blob; url: string } | null>(null);
  const ready = useRef<typeof found>(null);
  /** Settles when the photo in progress is ready, or can't be had */
  const pending = useRef<Promise<void> | null>(null);

  // The same photo can come as a new object on every draw: only another photo is worth fetching
  const placeKey = place ? `${place.source}|${place.thumb}` : "";
  useEffect(() => {
    ready.current = null;
    setFound(null);
    if (!place) return;
    const ctrl = new AbortController();
    let url = "";
    const job = (async () => {
      // The wide copy is on the phone already (it is the picture behind the form); the small one always exists
      for (const src of [widePhoto(place.thumb), place.thumb]) {
        try {
          const res = await fetch(src, { signal: ctrl.signal, referrerPolicy: "no-referrer" });
          if (!res.ok) continue;
          const blob = await squareCover(await res.blob());
          if (ctrl.signal.aborted) return;
          url = URL.createObjectURL(blob);
          ready.current = { photo: place, blob, url };
          setFound(ready.current);
          return;
        } catch {
          if (ctrl.signal.aborted) return;
          // No photo: the trip keeps its icon
        }
      }
    })();
    pending.current = job;
    void job.finally(() => {
      if (pending.current === job) pending.current = null;
    });
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeKey]);

  useEffect(
    () => () => {
      if (cover) URL.revokeObjectURL(cover.url);
    },
    [cover],
  );

  /** Puts a choice back, or (null) goes back to where it started */
  const restore = useCallback((c: BadgeChoice | null) => {
    setChose(c?.chose ?? false);
    setTab(c?.tab ?? "icon");
    setIcon(c?.icon ?? firstIcon ?? "compass");
    setColor(c?.color ?? firstColor ?? "indigo");
    setCover(c?.cover ? { ...c.cover, url: URL.createObjectURL(c.cover.blob) } : null);
  }, [firstIcon, firstColor]);
  useEffect(() => {
    if (before?.cover) restore(before);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usingPlace = auto && !chose;
  const kept = tab === "photo" && !cover && current && !usingPlace ? current : null;
  /** What the cover is right now: a photo with its address, or null for the icon */
  const shown = usingPlace ? (found ? { url: found.url, photo: found.photo as PlacePhoto | null, bytes: found.blob.size } : null) : tab === "photo" && cover ? { url: cover.url, photo: cover.photo, bytes: cover.blob.size } : null;

  const own = (blob: Blob, source: string, photo: PlacePhoto | null = null) => {
    setChose(true);
    setCover({ blob, url: URL.createObjectURL(blob), source, photo });
    setTab("photo");
  };
  const pickPlace = () => {
    if (found) own(found.blob, PLACE_COVER, found.photo);
  };

  /** What the person chose themselves; null while the cover is still Orbit's pick */
  const choice = useMemo<BadgeChoice | null>(() => (chose || color !== (firstColor ?? "indigo") ? { chose, tab, icon, color, cover: cover && { blob: cover.blob, source: cover.source, photo: cover.photo } } : null), [chose, tab, icon, color, cover, firstColor]);

  return {
    choice,
    restore,
    tab: usingPlace && found ? ("photo" as const) : tab,
    icon,
    color,
    kept,
    shown,
    found,
    /** Which tile is the chosen one */
    source: (usingPlace && found) || (kept?.credit && kept.credit.url === found?.photo.source) ? PLACE_COVER : (cover?.source ?? null),
    /** "Photo" is picked but there is no photo yet */
    unfinished: !usingPlace && tab === "photo" && !cover && !kept,
    preview: (kept ?? { kind: "icon", icon, color }) as TripBadge,
    pickTab(t: "icon" | "photo") {
      setChose(true);
      setTab(t);
      // Coming from the place's photo: it stays the photo until another one is picked
      if (t === "photo" && !cover && !current) pickPlace();
    },
    pickIcon(i: BadgeIcon) {
      setChose(true);
      setTab("icon");
      setIcon(i);
    },
    pickColor(c: BadgeColor) {
      setColor(c);
    },
    async pickPhoto(file: Blob, source: string) {
      try {
        own(await squareCover(file), source);
      } catch {
        toastError("Couldn't read that image");
      }
    },
    async pickPreset(p: CoverPreset) {
      try {
        own(await renderCoverPreset(p), p.id);
      } catch {
        toastError("Couldn't draw that cover");
      }
    },
    pickPlace,
    /** Saves the photo, when there is one, and gives the badge to put on the trip. */
    async store(): Promise<TripBadge> {
      const put = async (blob: Blob, photo: PlacePhoto | null): Promise<TripBadge> => {
        const blobKey = `badge-${newId()}`;
        await repo().putBlob(blobKey, blob);
        return { kind: "photo", blobKey, bytes: blob.size, ...(photo ? { credit: { text: creditLine(photo), url: photo.source } } : {}) };
      };
      if (usingPlace) {
        // The photo is still on its way: give it a moment
        if (!ready.current && pending.current) await Promise.race([pending.current, new Promise((r) => setTimeout(r, 3000))]);
        if (ready.current) return put(ready.current.blob, ready.current.photo);
        return kept ?? { kind: "icon", icon, color };
      }
      if (tab === "photo" && cover) return put(cover.blob, cover.photo);
      return kept ?? { kind: "icon", icon, color };
    },
  };
}

/** How the trip will look in lists: its photo with who made it, or its icon on its colour. */
export function CoverPreview({ badge, name }: { badge: BadgeDraft; name: string }) {
  const keptUrl = useBlobUrl(badge.kept?.blobKey ?? null);
  const url = badge.shown?.url ?? keptUrl;
  const credit = badge.shown?.photo ? { text: creditLine(badge.shown.photo), url: badge.shown.photo.source } : badge.shown ? null : (badge.kept?.credit ?? null);
  if (!url)
    return (
      <div className={cn("nt-cover", BADGE_COLOR_CLASS[badge.color].tile)}>
        <BadgeGlyph icon={badge.icon} className="absolute top-6 left-1/2 -translate-x-1/2 w-14 h-14" />
        <div>
          <b className="truncate">{name}</b>
        </div>
      </div>
    );
  return (
    <div className="nt-cover">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={badge.shown?.photo ? `Photo of ${badge.shown.photo.title}` : "The trip's cover"} />
      <div>
        <b className="truncate">{name}</b>
        {credit && (
          <a href={credit.url} target="_blank" rel="noopener noreferrer" className="block relative underline underline-offset-2 [overflow-wrap:anywhere] before:absolute before:-inset-y-3 before:inset-x-0 before:content-['']">
            {credit.text}
          </a>
        )}
      </div>
    </div>
  );
}

/** One of the trip's own photos, to use as its cover. */
function TripPhoto({ photo, on, onPick }: { photo: Photo; on: boolean; onPick: (blob: Blob) => void }) {
  const url = useBlobUrl(photo.thumbKey);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`Use ${photo.caption || photo.fileName} as the cover`}
      onClick={async () => {
        const b = await repo().getBlob(photo.blobKey);
        if (b) onPick(b);
        else toastError("That photo isn't on this phone yet");
      }}
      className={cn("bg-well", on && "nt-own-pick")}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" />}
    </button>
  );
}

/** Choosing the cover: an icon and a colour, or a photo from the place, the phone, the trip or Orbit's presets. */
export function CoverFields({ badge, photos = [] }: { badge: BadgeDraft; photos?: Photo[] }) {
  return (
    <div className="space-y-3.5">
      <Segmented
        label="Cover"
        options={[
          { key: "photo", label: "Photo" },
          { key: "icon", label: "Icon" },
        ]}
        value={badge.tab}
        onChange={badge.pickTab}
      />
      {badge.tab === "icon" ? (
        <>
          <div className="nt-tiles" role="group" aria-label="Icon">
            {BADGE_ICONS.map((ic) => (
              <button key={ic} type="button" className="nt-tile" aria-pressed={badge.icon === ic} onClick={() => badge.pickIcon(ic)}>
                <BadgeGlyph icon={ic} className="w-[22px] h-[22px]" />
                {BADGE_ICON_META[ic].label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 px-1" role="group" aria-label="Colour">
            {BADGE_COLORS.map((c) => (
              <button key={c} type="button" onClick={() => badge.pickColor(c)} aria-label={c} aria-pressed={badge.color === c} className="w-11 h-11 rounded-full flex items-center justify-center">
                <span className={cn("w-8 h-8 rounded-full transition", BADGE_COLOR_CLASS[c].dot, badge.color === c && cn("ring-2 ring-offset-2 ring-offset-warmbg", BADGE_COLOR_CLASS[c].ring))} aria-hidden />
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="nt-own">
            {badge.found && (
              <button type="button" aria-pressed={badge.source === "place"} aria-label={`Use the photo of ${badge.found.photo.title}`} onClick={badge.pickPlace} className={cn("bg-well", badge.source === "place" && "nt-own-pick")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={badge.found.url} alt="" />
              </button>
            )}
            <label className={cn("bg-card text-orbit-600 shadow-lift cursor-pointer focus-within:ring-2 focus-within:ring-orbit-600", badge.source === "device" && "nt-own-pick")}>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void badge.pickPhoto(f, "device");
                }}
              />
              <Icon name="image" className="w-[22px] h-[22px]" strokeWidth={1.9} />
              From your phone
            </label>
            {COVER_PRESETS.map((p) => (
              <button key={p.id} type="button" onClick={() => void badge.pickPreset(p)} aria-pressed={badge.source === p.id} aria-label={`${p.label} cover`} className={cn(p.css, badge.source === p.id && "nt-own-pick")}>
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {p.paths.map((d) => (
                    <path key={d} d={d} />
                  ))}
                </svg>
                <span className="text-white/95">{p.label}</span>
              </button>
            ))}
            {photos.slice(0, 6).map((p) => (
              <TripPhoto key={p.id} photo={p} on={badge.source === p.id} onPick={(b) => void badge.pickPhoto(b, p.id)} />
            ))}
          </div>
          {/* The place's photo is on show as a tile too, whether it is the cover or not */}
          {badge.found && badge.shown?.photo?.source !== badge.found.photo.source && badge.kept?.credit?.url !== badge.found.photo.source && (
            <a href={badge.found.photo.source} target="_blank" rel="noopener noreferrer" className="block relative t-label text-muted px-1 underline underline-offset-2 [overflow-wrap:anywhere] before:absolute before:-inset-y-3 before:inset-x-0 before:content-['']">
              {badge.found.photo.title}. {creditLine(badge.found.photo)}
            </a>
          )}
          <p className="t-label text-muted px-1">Cut to a square{badge.shown ? `, ${formatBytes(badge.shown.bytes)}` : ""}. {photos.length ? "The last ones are from this trip." : ""}</p>
        </>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DRAWN_COVERS } from "@/lib/cover-scene";
import { useBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { squareCover } from "@/lib/image";
import { formatBytes } from "@/lib/money";
import { repo } from "@/lib/repo";
import { BADGE_COLOR_CLASS } from "@/lib/theme";
import { BADGE_COLORS, BADGE_ICONS, type BadgeColor, type BadgeIcon, type Photo, type Trip, type TripBadge, type TripTheme } from "@/lib/types";
import { artFor, Img, isDrawnCover, ownCover } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import { toastError } from "../../ui/Toast";
import { BADGE_ICON_META, BadgeGlyph } from "../../ui/TripBadge";
import { cn } from "../../ui/cn";

const COLOR_THEME: Record<BadgeColor, TripTheme> = { indigo: "orbit", amber: "sunset", emerald: "forest", sky: "ocean", rose: "blossom", violet: "orbit" };
export const themeOf = (color: BadgeColor): TripTheme => COLOR_THEME[color];

/** An icon with a drawing of its own, as against the compass and the camera, which leave the place on show */
const hasDrawing = (icon: BadgeIcon) => isDrawnCover({ badge: { kind: "icon", icon, color: "indigo" } });
const PLAIN_ICON: BadgeIcon = "compass";

interface Cover {
  blob: Blob;
  url: string;
  /** Where it came from: the phone or one of the trip's photos */
  source: string;
}

/** What somebody chose for the cover, without the addresses the browser made for it: this can be kept and put back */
export interface BadgeChoice {
  tab: "icon" | "photo";
  icon: BadgeIcon;
  color: BadgeColor;
  /** A photo; null: the place, or the drawing its icon picks */
  cover: Omit<Cover, "url"> | null;
}

export type BadgeDraft = ReturnType<typeof useBadgeDraft>;

/**
 * A trip's cover while it is being chosen: Orbit's drawing of the place, the drawing an icon picks, or a square photo
 * made small on this phone. A trip shows its place until somebody picks something else.
 */
export function useBadgeDraft({ start, icon: firstIcon = PLAIN_ICON, color: firstColor = "indigo", before }: { start: TripBadge | null; icon?: BadgeIcon; color?: BadgeColor; /** What was chosen before New trip was closed */ before?: BadgeChoice | null }) {
  const startIcon = start?.kind === "icon" ? start.icon : firstIcon;
  const startColor = start?.kind === "icon" ? start.color : firstColor;
  const current = ownCover(start ?? undefined);
  const [tab, setTab] = useState<"icon" | "photo">(before?.tab ?? (hasDrawing(startIcon) && !current ? "icon" : "photo"));
  const [icon, setIcon] = useState<BadgeIcon>(before?.icon ?? startIcon);
  const [color, setColor] = useState<BadgeColor>(before?.color ?? startColor);
  const [cover, setCover] = useState<Cover | null>(null);
  /** The photo the trip has already, until something else is picked */
  const [kept, setKept] = useState(current);

  useEffect(
    () => () => {
      if (cover) URL.revokeObjectURL(cover.url);
    },
    [cover],
  );

  /** Puts a choice back, or (null) goes back to where it started */
  const restore = useCallback(
    (c: BadgeChoice | null) => {
      setTab(c?.tab ?? "photo");
      setIcon(c?.icon ?? startIcon);
      setColor(c?.color ?? startColor);
      setCover(c?.cover ? { ...c.cover, url: URL.createObjectURL(c.cover.blob) } : null);
    },
    [startIcon, startColor],
  );
  useEffect(() => {
    if (before?.cover) restore(before);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const own = (blob: Blob, source: string) => {
    setKept(null);
    setCover({ blob, url: URL.createObjectURL(blob), source });
  };
  const drawing = (i: BadgeIcon) => {
    setKept(null);
    setCover(null);
    setIcon(i);
  };
  const badge: TripBadge = { kind: "icon", icon, color };

  /** What the person chose themselves; null while the cover is still the place */
  const choice = useMemo<BadgeChoice | null>(() => (cover || icon !== startIcon || color !== startColor ? { tab, icon, color, cover: cover && { blob: cover.blob, source: cover.source } } : null), [tab, icon, color, cover, startIcon, startColor]);

  return {
    choice,
    restore,
    tab,
    icon,
    color,
    kept,
    /** A photo picked here */
    shown: cover && { url: cover.url, bytes: cover.blob.size },
    /** Which tile is the chosen one: a photo's, or "place" while the place is on show */
    source: cover?.source ?? (kept || hasDrawing(icon) ? null : "place"),
    /** The icon and colour, which people see on the invite whatever the cover is */
    badge,
    pickTab: setTab,
    pickIcon: drawing,
    pickPlace: () => drawing(hasDrawing(icon) ? PLAIN_ICON : icon),
    pickColor: setColor,
    async pickPhoto(file: Blob, source: string) {
      try {
        own(await squareCover(file), source);
      } catch {
        toastError("Couldn't read that image");
      }
    },
    /** Saves the photo, when there is one, and gives the badge to put on the trip. */
    async store(): Promise<TripBadge> {
      if (!cover) return kept ?? badge;
      const blobKey = `badge-${newId()}`;
      await repo().putBlob(blobKey, cover.blob);
      return { kind: "photo", blobKey, bytes: cover.blob.size };
    },
  };
}

/** The place the cover is for: a trip, or one being made */
export type CoverOf = Pick<Trip, "name" | "days" | "destinations">;

/** How the trip will look in lists: its own photo, or the drawing everyone sees. */
export function CoverPreview({ badge, of }: { badge: BadgeDraft; of: CoverOf }) {
  const keptUrl = useBlobUrl(badge.kept?.blobKey ?? null);
  const url = badge.shown?.url ?? keptUrl;
  return (
    <div className="nt-cover">
      <Img sources={[url ?? artFor({ ...of, badge: badge.badge })]} alt="The trip's cover" eager />
      <div>
        <b className="truncate">{of.name}</b>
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

/** Choosing the cover: the place, a photo from the phone or the trip, another of Orbit's drawings, or its icon and colour. */
export function CoverFields({ badge, of, photos = [] }: { badge: BadgeDraft; of: CoverOf; photos?: Photo[] }) {
  return (
    <div className="space-y-3.5">
      <Segmented
        label="Cover"
        options={[
          { key: "photo", label: "Picture" },
          { key: "icon", label: "Icon" },
        ]}
        value={badge.tab}
        onChange={badge.pickTab}
      />
      {badge.tab === "icon" ? (
        <>
          <div className="nt-tiles" role="group" aria-label="Icon">
            {BADGE_ICONS.map((ic) => (
              <button key={ic} type="button" className="nt-tile" aria-pressed={!badge.shown && !badge.kept && badge.icon === ic} onClick={() => badge.pickIcon(ic)}>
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
            <button type="button" aria-pressed={badge.source === "place"} aria-label="Use Orbit's drawing of the place" onClick={badge.pickPlace} className={cn("bg-well", badge.source === "place" && "nt-own-pick")}>
              <Img sources={[artFor(of)]} eager />
            </button>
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
            {DRAWN_COVERS.map((d) => {
              const on = !badge.shown && !badge.kept && badge.icon === d.icon;
              return (
                <button key={d.icon} type="button" onClick={() => badge.pickIcon(d.icon)} aria-pressed={on} aria-label={`${d.label}, one of Orbit's drawings`} className={cn("bg-well", on && "nt-own-pick")}>
                  <Img sources={[artFor({ name: "", days: [], badge: { kind: "icon", icon: d.icon, color: "indigo" } })]} />
                </button>
              );
            })}
            {photos.slice(0, 6).map((p) => (
              <TripPhoto key={p.id} photo={p} on={badge.source === p.id} onPick={(b) => void badge.pickPhoto(b, p.id)} />
            ))}
          </div>
          <p className="t-label text-muted px-1">
            {badge.shown || badge.kept ? `Cut to a square${badge.shown ? `, ${formatBytes(badge.shown.bytes)}` : ""}. ` : "The first one is Orbit's drawing of the place. "}
            {photos.length ? "The last ones are from this trip." : ""}
          </p>
        </>
      )}
    </div>
  );
}

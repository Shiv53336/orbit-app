"use client";

import type { ReactNode } from "react";
import { DRAWN_COVERS } from "@/lib/cover-scene";
import { tileFiles } from "@/lib/silhouette";
import type { BadgeIcon } from "@/lib/types";
import { artFor, Img, paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import "../../trip/info/info.css";

/** The drawing an icon stands for */
export const drawingOf = (icon: BadgeIcon) => artFor({ name: "", days: [], badge: { kind: "icon", icon, color: "indigo" } });

/**
 * The pictures a trip's cover is picked from, the same on Home, in New trip and in Trip info: the one of the place,
 * photos, one from the phone, and Orbit's drawings, each under its name.
 */
export function CoverChoices({
  before,
  place,
  photos,
  onFile,
  drawn,
  onDrawing,
  disabled,
}: {
  /** The cover now, when it is a photo */
  before?: ReactNode;
  place: { sources: string[]; name?: string; on: boolean; onPick: () => void };
  photos?: ReactNode;
  onFile: (file: File) => void;
  /** The chosen drawing's picture; null while the cover is something else */
  drawn: string | null;
  onDrawing: (icon: BadgeIcon) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="in-covers">
        {before}
        <button type="button" aria-pressed={place.on} disabled={disabled} onClick={place.onPick}>
          <Img sources={place.sources.flatMap(tileFiles)} eager />
          <span dir="auto">{place.name || "The place"}</span>
        </button>
        {photos}
      </div>
      <label className={`${paperBtn("line")} in-full my-3`}>
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFile(f);
          }}
        />
        <Icon name="image" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        Choose from your phone
      </label>
      <h3 className="in-covers-h">Orbit&apos;s drawings</h3>
      <div className="in-covers pb-1">
        {/* The drawing of the place is offered already, as the place itself: not a second time here */}
        {DRAWN_COVERS.filter((d) => drawingOf(d.icon) !== place.sources[0]).map((d) => (
          <button key={d.icon} type="button" aria-pressed={drawn === drawingOf(d.icon)} disabled={disabled} onClick={() => onDrawing(d.icon)}>
            <Img sources={tileFiles(drawingOf(d.icon))} eager />
            <span>{d.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}

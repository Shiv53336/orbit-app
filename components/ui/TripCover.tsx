"use client";

import { useId } from "react";
import { useBlobUrl } from "@/lib/hooks";
import { sceneFor } from "@/lib/cover-scene";
import type { Trip } from "@/lib/types";
import { cn } from "./cn";
import { sceneSvg } from "./coverScene";

/** A trip's cover: its photo badge if it has one, otherwise a scene drawn for where it goes. */
export function TripCover({ trip, className }: { trip: Pick<Trip, "name" | "days" | "badge">; className?: string }) {
  const id = useId().replace(/:/g, "");
  const photo = useBlobUrl(trip.badge?.kind === "photo" ? trip.badge.blobKey : null);
  return (
    <div className={cn("overflow-hidden", !/\b(absolute|fixed)\b/.test(className ?? "") && "relative", className)} aria-hidden>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <svg
          viewBox="0 0 160 100"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full"
          dangerouslySetInnerHTML={{
            __html: sceneSvg(sceneFor(trip), `cv${id}`),
          }}
        />
      )}
    </div>
  );
}

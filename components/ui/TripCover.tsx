"use client";

import { useId } from "react";
import { useBlobUrl } from "@/lib/hooks";
import { sceneFor, type CoverScene } from "@/lib/cover-scene";
import type { Trip } from "@/lib/types";
import { cn } from "./cn";

function sceneSvg(kind: CoverScene, g: string): string {
  const sky = (a: string, b: string) =>
    `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="160" height="100" fill="url(#${g})"/>`;
  const pines = (y: number, c: string) => [12, 26, 44, 120, 136, 150].map((x, i) => `<path d="M${x} ${y - 14 - (i % 2) * 4} L${x - 6} ${y} H${x + 6}Z" fill="${c}"/>`).join("");
  switch (kind) {
    case "beach":
      return (
        sky("#f7c97f", "#ee9a6b") +
        '<circle cx="112" cy="52" r="13" fill="#fff2cf"/><rect y="60" width="160" height="24" fill="#3f5a8a"/><rect y="65" width="160" height="2" fill="#6a87bd" opacity=".7"/><rect y="72" width="160" height="2" fill="#6a87bd" opacity=".5"/><path d="M0 82 Q80 74 160 84 V100 H0Z" fill="#e7d3a1"/><path d="M30 94 C32 76 30 62 36 46" stroke="#14213d" stroke-width="3" fill="none"/><path d="M36 46 C26 40 16 42 10 48 M36 46 C44 36 56 36 62 42 M36 46 C30 34 30 28 34 22 M36 46 C46 46 54 52 56 60 M36 46 C26 50 22 58 22 64" stroke="#14213d" stroke-width="3" fill="none" stroke-linecap="round"/>'
      );
    case "hills":
      return (
        sky("#cfe0f2", "#eef3f9") +
        '<path d="M0 62 L30 30 L52 50 L80 16 L108 48 L130 28 L160 56 V100 H0Z" fill="#9fb3cf"/><path d="M80 16 L71 28 L78 26 L84 30 L89 24Z M30 30 L23 38 L30 35 L36 38Z M130 28 L123 36 L131 33 L137 36Z" fill="#fff"/><path d="M0 80 L40 54 L70 72 L100 56 L160 80 V100 H0Z" fill="#3f5a8a"/>' +
        pines(96, "#14213d")
      );
    case "temple":
      return (
        sky("#f6e7c8", "#f1d6a8") +
        '<circle cx="40" cy="34" r="10" fill="#fff6dc"/><path d="M0 70 Q40 42 80 62 T160 56 V100 H0Z" fill="#c9a54a" opacity=".6"/><path d="M0 86 Q50 68 100 82 T160 78 V100 H0Z" fill="#8c7a3a"/><path d="M96 86 L98 68 L118 68 L120 86Z M99 68 L101 56 L115 56 L117 68Z M102 56 L104 46 L112 46 L114 56Z M104 46 L108 37 L112 46Z" fill="#14213d"/>'
      );
    case "ruins":
      return (
        sky("#f3dcb2", "#efc893") +
        '<circle cx="124" cy="30" r="9" fill="#fff4d6"/><ellipse cx="34" cy="80" rx="30" ry="20" fill="#b97f4c"/><ellipse cx="62" cy="70" rx="18" ry="14" fill="#c9905a"/><ellipse cx="18" cy="62" rx="12" ry="10" fill="#a8703f"/><rect x="96" y="56" width="50" height="6" fill="#6b4a2b"/><rect x="100" y="62" width="5" height="26" fill="#6b4a2b"/><rect x="118" y="62" width="5" height="26" fill="#6b4a2b"/><rect x="136" y="62" width="5" height="26" fill="#6b4a2b"/><rect y="88" width="160" height="12" fill="#a8703f"/>'
      );
    case "river":
      return (
        sky("#dbe4f3", "#eef3f9") +
        '<path d="M0 58 Q40 30 80 52 T160 44 V100 H0Z" fill="#6a87bd"/><path d="M0 72 Q50 52 100 68 T160 62 V100 H0Z" fill="#3f5a8a"/><path d="M0 84 Q60 76 100 86 T160 82 V100 H0Z" fill="#a9c1e0"/><rect x="60" y="74" width="44" height="5" fill="#e6e2d8"/>'
      );
    case "road":
      return (
        sky("#dbe4f3", "#f7f5f0") +
        '<path d="M0 60 L40 36 L70 54 L110 30 L160 58 V100 H0Z" fill="#9fb3cf"/><path d="M60 100 L76 58 H84 L100 100Z" fill="#565d6b"/><path d="M80 62 V70 M80 76 V86 M80 92 V100" stroke="#f7f5f0" stroke-width="2"/>'
      );
    case "city":
      return (
        sky("#14213d", "#1f3a68") +
        [10, 24, 38, 52, 66, 80, 94, 108, 122, 136, 150].map((x, i) => `<circle cx="${x}" cy="${(36 + Math.sin(i) * 3).toFixed(1)}" r="2" fill="#e9c46a"/>`).join("") +
        '<path d="M0 100 V70 H20 V60 H40 V74 H62 V56 H84 V72 H104 V64 H128 V76 H160 V100Z" fill="#0b1220"/>'
      );
    default:
      return '<rect width="160" height="100" fill="#1f3a68"/><ellipse cx="80" cy="50" rx="56" ry="22" fill="none" stroke="#3f5a8a" stroke-width="2" transform="rotate(-18 80 50)"/><circle cx="80" cy="50" r="12" fill="#14213d"/><circle cx="128" cy="36" r="6" fill="#e9c46a"/>';
  }
}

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

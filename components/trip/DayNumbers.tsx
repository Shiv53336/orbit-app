"use client";

import { useEffect, useMemo } from "react";
import { dayClimb, dayHeights, dayTotals, onTheWay, spotOn } from "@/lib/dayNumbers";
import { sortStops } from "@/lib/dates";
import { stopPlace } from "@/lib/planText";
import { legKind } from "@/lib/routing/kinds";
import { fmtClimbTime, fmtDistance, fmtHeight } from "@/lib/track";
import type { Day, LatLng } from "@/lib/types";
import { fmtKm } from "@/lib/geo";
import type { DistanceUnit } from "@/lib/units";
import { Button } from "../ui/Button";
import { StatusChip } from "../ui/Chip";
import { cn } from "../ui/cn";
import { HeightGraph } from "./HeightGraph";
import { shortPlace } from "./placeName";

/**
 * Under the map, for the picked day: how far, how long and how much climb, and the height graph for a day
 * with the organiser's own track or a walk a server routed on foot. Sliding a finger along the graph moves
 * a marker on the map (`onScrub`). Hours that come from the walking rule or a recording say so.
 */
export function DayNumbers({ day, n, en, unit, me, color, small = false, onScrub, onTrack }: { day: Day; n: number; en: boolean; unit: DistanceUnit; /** My own position, when I turned it on: marks where I am along the way */ me?: LatLng | null; color: string; /** Over the full-screen map: only the graph */ small?: boolean; onScrub: (at: LatLng | null) => void; onTrack?: () => void }) {
  const total = useMemo(() => dayTotals(day), [day]);
  const climb = useMemo(() => dayClimb(day), [day]);
  const heights = useMemo(() => dayHeights(day, (s) => shortPlace(stopPlace(s, en))), [day, en]);
  const way = useMemo(() => (heights && me ? onTheWay(heights, me) : null), [heights, me]);
  const stops = useMemo(() => sortStops(day.stops), [day.stops]);
  const onFoot = !!day.track?.up || stops.slice(1).some((s, i) => ["walk", "hike"].includes(legKind(stops[i], s)));
  const minutes = total.aboutMinutes ?? total.travelMinutes;
  const recorded = !!day.track?.minutes && !!total.aboutMinutes;
  // Another day's graph: its marker goes
  useEffect(() => () => onScrub(null), [n, onScrub]);
  if (!total.known || (!heights && small)) return null;

  const tiles = [
    { val: fmtKm(total.km, total.estimated, unit), lbl: "distance" },
    ...(minutes > 0 ? [{ val: fmtClimbTime(minutes), lbl: total.aboutMinutes ? (recorded ? "from the recording" : "estimate") : onFoot ? "on the way" : "driving" }] : []),
    ...(climb ? [{ val: fmtHeight(climb.up, unit), lbl: "climb" }] : []),
  ];
  return (
    <section aria-label={`Day ${n}: distance, time and climb`} className={cn("border-t border-line px-3.5 space-y-3", small ? "py-2" : "py-3")}>
      {!small && (
        <dl className="flex items-stretch divide-x divide-line">
          {tiles.map((t) => (
            <div key={t.lbl} className="flex-1 min-w-0 px-1 text-center flex flex-col-reverse justify-end">
              <dt className="t-label text-muted">{t.lbl}</dt>
              <dd className="t-title text-ink">{t.val}</dd>
            </div>
          ))}
        </dl>
      )}
      {heights && <HeightGraph profile={heights.profile} startName={heights.startName} endName={heights.endName} places={heights.places} unit={unit} position={way?.at ?? null} color={color} onScrub={(m) => onScrub(m === null ? null : spotOn(heights, m))} />}
      {way?.next && (
        <p className="t-label text-ink">
          <span className="font-semibold">Next: {way.next.name}</span> {fmtDistance(way.next.metres, unit)}, about {fmtClimbTime(way.next.minutes)}
        </p>
      )}
      {!small && total.aboutMinutes ? (
        <p className="t-label text-muted">{recorded ? "The time is how long the recording took. Your group may be slower." : "The time is an estimate from the distance and the climb, without rests."}</p>
      ) : null}
      {!small && (day.track || onTrack) && (
        <div className="flex items-center justify-between gap-3">
          {day.track ? (
            <StatusChip tone="success" icon="cloudCheck">
              Works offline
            </StatusChip>
          ) : (
            <p className="t-label text-muted min-w-0">Recorded this day yourself? Your own track shows the way with no signal.</p>
          )}
          {onTrack && (
            <Button variant="secondary" size="md" icon={day.track ? "pencil" : "upload"} className="min-h-12 shrink-0" onClick={onTrack}>
              {day.track ? "Change the track" : "Add a track"}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

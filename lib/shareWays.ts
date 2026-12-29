import { haversineKm } from "./haversine";
import { legKind } from "./routing/kinds";
import { isRoadMode, legMode, OFF_ROAD } from "./travel";
import type { Stop } from "./types";

/**
 * How far each stop of a day is from the one before it, for the view-only link (lib/shareLink.ts). The Plan's own sums
 * are in lib/geo.ts, which brings the screens along; the server makes the shared copy, so this is the short version of
 * them: the same km, and nothing where the Plan would ask to check a pin. No place on a map leaves the trip with it.
 */
export interface Way {
  km?: number;
  /** A straight-line guess, not a road */
  about?: boolean;
  /** A drive with stops on the way: where it ends */
  to?: string;
}

const min = (t: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** Faster than this between two stops, or this far with no times to go by, and a pin is probably wrong (lib/geo.ts has the same) */
const FASTEST = { road: 140, train: 350 };
const FARTHEST = { road: 700, train: 3000 };

function believable(a: Stop, b: Stop, km: number): boolean {
  const mode = legMode(a, b);
  if (mode === "flight") return true;
  const by = mode === "train" ? "train" : "road";
  const [from, to] = [min(a.time), min(b.time)];
  const guessed = !!a.said || !!b.said;
  if (from !== null && to !== null && to > from && !guessed) return km / ((to - from) / 60) <= FASTEST[by];
  return km <= FARTHEST[by];
}

const f5 = (n: number) => n.toFixed(5);

function wayTo(a: Stop, b: Stop): Way {
  const typed = a.legOverride;
  if (typed && (!typed.toStopId || typed.toStopId === b.id)) return { km: typed.km };
  if (!a.coords || !b.coords) return {};
  const mode = legMode(a, b);
  const drive = isRoadMode(mode);
  const road = a.road;
  // The road as it was worked out for the Plan, while both stops stand where they did
  const same = !!road && road.key === `${b.id}|${f5(a.coords.lat)},${f5(a.coords.lng)}|${f5(b.coords.lat)},${f5(b.coords.lng)}` && (road.kind ?? "drive") === legKind(a, b);
  const far = haversineKm(a.coords, b.coords) * (drive || !mode || mode === "drive" ? 1.3 : OFF_ROAD[mode].factor);
  const km = same ? road.km : !drive && far < 10 ? Math.round(far * 10) / 10 : Math.round(far);
  return believable(a, b, km) ? { km, ...(same ? {} : { about: true }) } : {};
}

/** One entry for each stop; the first has nothing before it. */
export function waysTo(stops: Stop[]): Way[] {
  let past = 0;
  return stops.map((_, i) => {
    if (!i) return {};
    const from = stops[i - 1];
    // A drive the plan gives as one, past stops on the way: its km stand once, where it sets off
    if (i - 1 >= past && from.drive) {
      const end = stops.findIndex((s) => s.id === from.drive!.toStopId);
      if (end > i - 1) {
        past = end;
        return from.drive.km > 0 ? { km: from.drive.km, to: from.drive.to } : {};
      }
    }
    return i <= past ? {} : wayTo(from, stops[i]);
  });
}

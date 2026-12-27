import type { Router } from "../roads";
import type { LatLng } from "../types";
import { alongLine, climbOf } from "./estimate";
import { RouteError, type Ask, type ProviderSpec, type RoutedKind, type RoutedPath } from "./types";

/**
 * OpenRouteService: the free stopgap until the owners' own server is up. A free key allows about
 * 2,000 routes and 500 matrices a day, 40 a minute (docs/MAPS_SERVER.md). It has a hiking profile
 * and returns heights with the line. Shapes follow the service's API reference; not run against the
 * live service in the build environment.
 */

const PROFILE: Record<RoutedKind, string> = { drive: "driving-car", walk: "foot-walking", hike: "foot-hiking", cycle: "cycling-regular" };

const lngLat = (p: LatLng) => [Number(p.lng.toFixed(6)), Number(p.lat.toFixed(6))];
const headers = (router: Router): Record<string, string> | undefined => (router.key ? { Authorization: router.key } : undefined);
const onFoot = (kind: RoutedKind) => kind === "walk" || kind === "hike";

interface Segment {
  distance?: number;
  duration?: number;
  ascent?: number;
  descent?: number;
}
interface Feature {
  geometry?: { coordinates?: number[][] };
  properties?: { segments?: Segment[]; way_points?: number[]; summary?: Segment; ascent?: number; descent?: number };
}

/** ORS error numbers: no road or path near a pin, or none between the two. */
const NO_WAY = new Set([2009, 2010, 2099]);
/** The request is bigger than the plan allows (too far, too many points). */
const OVER_LIMIT = new Set([2004, 6004, 6020]);

export const ors: ProviderSpec = {
  kinds: ["drive", "walk", "hike", "cycle"],
  maxPoints: 20,
  // 40 requests a minute on the free plan
  minGapMs: 1_600,

  ask: (router, points, kind): Ask => ({
    url: `${router.url}/v2/directions/${PROFILE[kind]}/geojson`,
    body: { coordinates: points.map(lngLat), ...(onFoot(kind) ? { elevation: true } : {}) },
    headers: headers(router),
  }),

  read(reply, points): RoutedPath[] {
    const f = (reply as { features?: Feature[] } | null)?.features?.[0];
    const coords = f?.geometry?.coordinates;
    const props = f?.properties;
    if (!Array.isArray(coords) || coords.length < 2 || !props) throw new RouteError("bad-reply", "no route in the reply");
    const n = points.length - 1;
    const segments = props.segments?.length === n ? props.segments : n === 1 && props.summary ? [{ ...props.summary, ascent: props.ascent, descent: props.descent }] : null;
    const cuts = props.way_points?.length === n + 1 ? props.way_points : n === 1 ? [0, coords.length - 1] : null;
    if (!segments || !cuts) throw new RouteError("bad-reply", "the reply does not split into legs");
    return segments.map((seg, i) => {
      const part = coords.slice(cuts[i], cuts[i + 1] + 1);
      if (part.length < 2 || typeof seg.distance !== "number" || typeof seg.duration !== "number") throw new RouteError("bad-reply", "a leg without a line or summary");
      const line = part.map((c) => ({ lat: c[1], lng: c[0] }));
      const path: RoutedPath = { line, metres: seg.distance, seconds: seg.duration };
      if (part.every((c) => typeof c[2] === "number")) {
        const at = alongLine(line);
        path.profile = part.map((c, j) => ({ at: Math.round(at[j]), height: c[2] }));
        const own = climbOf(path.profile);
        path.climb = Math.round(seg.ascent ?? own.climb);
        path.descent = Math.round(seg.descent ?? own.descent);
      }
      return path;
    });
  },

  whyNot(_status, reply) {
    const e = (reply as { error?: { code?: number; message?: string } | string } | null)?.error;
    const code = typeof e === "object" ? e?.code : undefined;
    const detail = typeof e === "string" ? e : e?.message ? `${code ?? ""} ${e.message}`.trim() : undefined;
    if (code !== undefined && NO_WAY.has(code)) return { reason: "no-route", detail };
    if (code !== undefined && OVER_LIMIT.has(code)) return { reason: "refused", detail };
    return { reason: "bad-reply", detail };
  },

  askMatrix: (router, points, kind): Ask => ({ url: `${router.url}/v2/matrix/${PROFILE[kind]}`, body: { locations: points.map(lngLat), metrics: ["duration", "distance"] }, headers: headers(router) }),

  readMatrix(reply, n) {
    const r = (reply ?? {}) as { durations?: (number | null)[][]; distances?: (number | null)[][] };
    const square = (m: unknown): m is (number | null)[][] => Array.isArray(m) && m.length === n && m.every((row) => Array.isArray(row) && row.length === n);
    if (!square(r.durations)) throw new RouteError("bad-reply", "matrix of the wrong size");
    const clean = (m: (number | null)[][]) => m.map((row) => row.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null)));
    return { seconds: clean(r.durations), metres: square(r.distances) ? clean(r.distances) : r.durations.map((row) => row.map(() => null)) };
  },
};

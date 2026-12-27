import { decodePolyline } from "../roads";
import type { LatLng } from "../types";
import { RouteError, type ProviderSpec, type RoutedPath } from "./types";

/**
 * OSRM: what Orbit has used so far (the public demo server unless NEXT_PUBLIC_ROUTER_URL says
 * otherwise). Car only: it is never asked for a walk or a trek. The demo server allows about one
 * request a second and is not meant for a paid product.
 */

const coords = (points: LatLng[]) => points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");

/** Cuts one line into legs at the vertex nearest each middle point, walking forward. */
export function cutLine(line: LatLng[], middles: LatLng[]): LatLng[][] {
  const cuts = [0];
  let from = 0;
  for (const target of middles) {
    let best = from;
    let bestD = Infinity;
    for (let i = from; i < line.length; i++) {
      const d = (line[i].lat - target.lat) ** 2 + (line[i].lng - target.lng) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    cuts.push(best);
    from = best;
  }
  cuts.push(line.length - 1);
  return cuts.slice(0, -1).map((c, i) => line.slice(c, cuts[i + 1] + 1));
}

export const osrm: ProviderSpec = {
  kinds: ["drive"],
  maxPoints: 25,
  // The public demo server asks for at most one request a second
  minGapMs: 1_100,

  ask: (router, points) => ({
    url: `${router.url}/route/v1/driving/${coords(points)}?overview=full&geometries=polyline&steps=false`,
    headers: router.key ? { "X-Api-Key": router.key } : undefined,
  }),

  read(reply, points): RoutedPath[] {
    const r = (reply ?? {}) as { code?: string; routes?: { geometry?: string; legs?: { distance?: number; duration?: number }[] }[]; waypoints?: { location?: [number, number] }[] };
    const route = r.routes?.[0];
    if (r.code !== "Ok" || !route?.geometry || !route.legs || route.legs.length !== points.length - 1) throw new RouteError(r.code && r.code !== "Ok" ? "no-route" : "bad-reply", r.code);
    const middles = points.slice(1, -1).map((p, i) => {
      const loc = r.waypoints?.[i + 1]?.location;
      return loc ? { lat: loc[1], lng: loc[0] } : p;
    });
    const parts = cutLine(decodePolyline(route.geometry), middles);
    return route.legs.map((leg, i) => {
      if (typeof leg.distance !== "number" || typeof leg.duration !== "number") throw new RouteError("bad-reply", "a leg without distance or time");
      return { line: parts[i].length >= 2 ? parts[i] : [points[i], points[i + 1]], metres: leg.distance, seconds: leg.duration };
    });
  },

  whyNot(_status, reply) {
    const r = (reply ?? {}) as { code?: string; message?: string };
    const detail = r.code ? `${r.code} ${r.message ?? ""}`.trim() : undefined;
    return { reason: r.code === "NoRoute" || r.code === "NoSegment" ? "no-route" : "bad-reply", detail };
  },

  askMatrix: (router, points) => ({ url: `${router.url}/table/v1/driving/${coords(points)}?annotations=duration,distance`, headers: router.key ? { "X-Api-Key": router.key } : undefined }),

  readMatrix(reply, n) {
    const r = (reply ?? {}) as { code?: string; durations?: (number | null)[][]; distances?: (number | null)[][] };
    const square = (m: unknown): m is (number | null)[][] => Array.isArray(m) && m.length === n && m.every((row) => Array.isArray(row) && row.length === n);
    if (r.code !== "Ok" || !square(r.durations)) throw new RouteError("bad-reply", r.code ?? "matrix of the wrong size");
    return { seconds: r.durations, metres: square(r.distances) ? r.distances : r.durations.map((row) => row.map(() => null)) };
  },
};

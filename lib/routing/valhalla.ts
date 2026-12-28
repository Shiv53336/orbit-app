import { decodePolyline, encodePolyline, type Router } from "../roads";
import type { LatLng } from "../types";
import { RouteError, type Ask, type ProfilePoint, type ProviderSpec, type RoutedKind, type RoutedPath } from "./types";

/**
 * Valhalla: the route server Orbit's owners run themselves (docs/MAPS_SERVER.md). One server does
 * drives, walks, treks and cycling, heights along a line, a time matrix and its own best order.
 * Request and reply shapes follow Valhalla's API reference; they were not run against a live
 * server in the build environment (outside hosts are blocked there).
 */

const COSTING: Record<RoutedKind, "auto" | "pedestrian" | "bicycle"> = { drive: "auto", walk: "pedestrian", hike: "pedestrian", cycle: "bicycle" };

/**
 * What makes a walk a trek for Valhalla: any trail difficulty OpenStreetMap knows (sac_scale 0 to 6;
 * the default 1 keeps to easy paths and would send a trek round by road), no steering away from
 * hills, and a group's pace.
 */
export const HIKING_OPTIONS = { max_hiking_difficulty: 6, use_hills: 1, walking_speed: 4 } as const;

const place = (p: LatLng) => ({ lat: p.lat, lon: p.lng });
const costing = (kind: RoutedKind) => ({ costing: COSTING[kind], ...(kind === "hike" ? { costing_options: { pedestrian: HIKING_OPTIONS } } : {}) });
const headers = (router: Router): Record<string, string> | undefined => (router.key ? { "X-Api-Key": router.key } : undefined);
const ask = (router: Router, path: string, body: unknown): Ask => ({ url: `${router.url}/${path}`, body, headers: headers(router) });

interface Trip {
  status?: number;
  legs?: { shape?: string; summary?: { length?: number; time?: number } }[];
  locations?: { original_index?: number }[];
  summary?: { length?: number; time?: number };
}

function tripOf(reply: unknown): Trip {
  const trip = (reply as { trip?: Trip } | null)?.trip;
  if (!trip || (trip.status ?? 0) !== 0 || !Array.isArray(trip.legs)) throw new RouteError("bad-reply", "no trip in the reply");
  return trip;
}

/** Valhalla's error numbers that mean "there is no way" (no road or path near a pin, or none between the two). */
const NO_WAY = new Set([170, 171, 441, 442, 443, 444]);
/** …and those that mean the request is over the limits the server was set up with. */
const OVER_LIMIT = new Set([150, 151, 152, 153, 154, 155, 156, 157, 158]);

export const valhalla: ProviderSpec = {
  kinds: ["drive", "walk", "hike", "cycle"],
  maxPoints: 20,
  // Orbit's own server: a short pause is enough
  minGapMs: 150,

  ask: (router, points, kind) => ask(router, "route", { locations: points.map((p) => ({ ...place(p), type: "break" })), ...costing(kind), units: "kilometers", directions_type: "none" }),

  read(reply, points): RoutedPath[] {
    const legs = tripOf(reply).legs!;
    if (legs.length !== points.length - 1) throw new RouteError("bad-reply", `${legs.length} legs for ${points.length} points`);
    return legs.map((leg) => {
      if (!leg.shape || typeof leg.summary?.length !== "number" || typeof leg.summary.time !== "number") throw new RouteError("bad-reply", "a leg without shape or summary");
      return { line: decodePolyline(leg.shape, 6), metres: leg.summary.length * 1000, seconds: leg.summary.time };
    });
  },

  whyNot(_status, reply) {
    const r = (reply ?? {}) as { error_code?: number; error?: string };
    const detail = r.error ? `${r.error_code ?? ""} ${r.error}`.trim() : undefined;
    if (r.error_code !== undefined && NO_WAY.has(r.error_code)) return { reason: "no-route", detail };
    if (r.error_code !== undefined && OVER_LIMIT.has(r.error_code)) return { reason: "refused", detail };
    return { reason: "bad-reply", detail };
  },

  /** /height: heights along the leg's own line, one sample about every sixtieth of it (never closer than 30 m, the data's grain). */
  askHeight: (router, path) => ask(router, "height", { encoded_polyline: encodePolyline(path.line, 6), shape_format: "polyline6", range: true, resample_distance: Math.max(30, Math.round(path.metres / 60)) }),

  readHeight(reply): ProfilePoint[] {
    const rows = (reply as { range_height?: [number, number | null][] } | null)?.range_height;
    if (!Array.isArray(rows)) throw new RouteError("bad-reply", "no range_height");
    // null = no height data at that point (outside the elevation files on the server)
    return rows.filter((r) => Array.isArray(r) && typeof r[0] === "number" && typeof r[1] === "number").map((r) => ({ at: r[0], height: r[1] as number }));
  },

  askMatrix: (router, points, kind) => ask(router, "sources_to_targets", { sources: points.map(place), targets: points.map(place), ...costing(kind), units: "kilometers" }),

  readMatrix(reply, n) {
    const rows = (reply as { sources_to_targets?: { time?: number | null; distance?: number | null }[][] } | null)?.sources_to_targets;
    if (!Array.isArray(rows) || rows.length !== n || rows.some((r) => !Array.isArray(r) || r.length !== n)) throw new RouteError("bad-reply", "matrix of the wrong size");
    const num = (v: unknown, k = 1) => (typeof v === "number" && Number.isFinite(v) ? v * k : null);
    return { seconds: rows.map((r) => r.map((c) => num(c?.time))), metres: rows.map((r) => r.map((c) => num(c?.distance, 1000))) };
  },

  /** /optimized_route keeps the first and last point and orders the ones between. It cannot hold a stop at a fixed time. */
  askOrder: (router, points, kind) => ask(router, "optimized_route", { locations: points.map(place), ...costing(kind), units: "kilometers", directions_type: "none" }),

  readOrder(reply, n) {
    const trip = tripOf(reply);
    const order = (trip.locations ?? []).map((l) => l.original_index);
    if (order.length !== n || [...order].sort((a, b) => (a ?? -1) - (b ?? -1)).some((v, i) => v !== i)) throw new RouteError("bad-reply", "no visiting order in the reply");
    if (typeof trip.summary?.length !== "number" || typeof trip.summary.time !== "number") throw new RouteError("bad-reply", "no summary");
    return { order: order as number[], metres: trip.summary.length * 1000, seconds: trip.summary.time };
  },
};

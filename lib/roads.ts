import { nightStop } from "./nightStop";
import { sortStops } from "./dates";
import { PROVIDERS, canRoute, routeChain } from "./routing/engine";
import { legKind } from "./routing/kinds";
import { isRouted, type RoutedKind } from "./routing/types";
import { arcLine, isRoadMode, legMode, type TravelMode } from "./travel";
import type { Day, LatLng, RoadLeg, Stop } from "./types";
import { going } from "./skipped";
import { haversineKm } from "./haversine";

/**
 * Routes between stops. A day's stops with map pins are sent to the route server as one
 * request per run of legs travelled the same way; the answer is split per leg, simplified and
 * saved on the stop it starts from, so the map, the schedule and trip videos follow real roads
 * and paths — offline too. A flight, a train or a boat (travel.ts) is never sent and is drawn
 * as a dashed line. A walk or a trek is sent only to a server that can route on foot
 * (Valhalla, OpenRouteService); the car-only OSRM server is never asked for one.
 */

/**
 * The routers Orbit can talk to. How each is asked and read is in lib/routing (PROVIDERS):
 * osrm = car only, what Orbit started with; valhalla = the owners' own server (docs/MAPS_SERVER.md);
 * ors = OpenRouteService, the free stopgap.
 */
export const ROUTER_KINDS = ["osrm", "valhalla", "ors"] as const;
export type RouterKind = (typeof ROUTER_KINDS)[number];
export interface Router {
  kind: RouterKind;
  /** No trailing slash */
  url: string;
  /** The key the server asks for, if any (NEXT_PUBLIC_ROUTER_KEY). It ships inside the app, so it is not a secret. */
  key?: string;
}

/** Public OSRM demo server: fair use only (≈1 request/second), car only, no uptime promise. */
export const DEFAULT_ROUTER: Router = { kind: "osrm", url: "https://router.project-osrm.org" };

/**
 * Reads the one router setting: an address ("https://routes.example.com", taken as OSRM) or a kind and an
 * address ("valhalla+https://routes.example.com"). Empty or a kind Orbit doesn't know: the default router.
 * The optional key goes with the address given; the default router never gets it.
 */
export function routerFrom(setting: string | undefined | null, key?: string | null): Router {
  const m = /^(?:([a-z0-9]+)\+)?(https?:\/\/.+)$/i.exec((setting ?? "").trim());
  if (!m) return DEFAULT_ROUTER;
  const kind = (m[1] ?? "osrm").toLowerCase() as RouterKind;
  if (!ROUTER_KINDS.includes(kind)) return DEFAULT_ROUTER;
  const k = (key ?? "").trim();
  return { kind, url: m[2].replace(/\/+$/, ""), ...(k ? { key: k } : {}) };
}

/**
 * The router in use. This is the only place the setting is read: point NEXT_PUBLIC_ROUTER_URL at Orbit's own
 * server to change it ("valhalla+https://…"), with NEXT_PUBLIC_ROUTER_KEY when the server asks for a key.
 */
export const ROUTER: Router = routerFrom(process.env.NEXT_PUBLIC_ROUTER_URL, process.env.NEXT_PUBLIC_ROUTER_KEY);

const f5 = (n: number) => n.toFixed(5);

/** Which drive a saved road belongs to: changes when the next stop changes or either stop moves. */
export function roadKey(a: Pick<Stop, "coords">, b: Pick<Stop, "id" | "coords">): string {
  return `${b.id}|${f5(a.coords!.lat)},${f5(a.coords!.lng)}|${f5(b.coords!.lat)},${f5(b.coords!.lng)}`;
}

/**
 * The saved route from a to b, if it still matches both stops and the way the leg is travelled:
 * a road saved for a drive is not the shape of the same leg once the plan says it is a walk.
 */
export function roadFor(a: Stop, b: Stop): RoadLeg | null {
  if (!a.road || !a.coords || !b.coords) return null;
  return a.road.key === roadKey(a, b) && (a.road.kind ?? "drive") === legKind(a, b) ? a.road : null;
}

/**
 * Whether the way from a to b is one the router can work out and hasn't yet: until its road is saved, all Orbit has is a
 * straight line, and the road is mostly another number. A flight, a train or a boat never gets one: its guess stays.
 */
export function roadToCome(a: Stop, b: Stop, router: Router = ROUTER): boolean {
  const kind = legKind(a, b);
  return !!a.coords && !!b.coords && isRouted(kind) && canRoute(kind, router) && !roadFor(a, b);
}

// ---------- polyline (Google encoding, [lat, lng]) ----------

export function encodePolyline(points: LatLng[], precision = 5): string {
  const k = 10 ** precision;
  let out = "";
  let pLat = 0;
  let pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const p of points) {
    const lat = Math.round(p.lat * k);
    const lng = Math.round(p.lng * k);
    out += enc(lat - pLat) + enc(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}

export function decodePolyline(s: string, precision = 5): LatLng[] {
  const k = 10 ** precision;
  const out: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i <= s.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    lat += next();
    lng += next();
    out.push({ lat: lat / k, lng: lng / k });
  }
  return out;
}

/** Douglas–Peucker in degrees (≈ 0.0002° ≈ 20 m): keeps the bends, drops the noise. */
export function simplify(points: LatLng[], tolerance = 0.0002): LatLng[] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const A = points[a];
    const B = points[b];
    const dx = B.lng - A.lng;
    const dy = B.lat - A.lat;
    const len2 = dx * dx + dy * dy;
    let maxD = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const P = points[i];
      let t = len2 ? ((P.lng - A.lng) * dx + (P.lat - A.lat) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = A.lng + t * dx - P.lng;
      const ey = A.lat + t * dy - P.lat;
      const d = ex * ex + ey * ey;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > tolerance * tolerance) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

// ---------- what needs fetching ----------

export interface RoadChain {
  day: number;
  /** Consecutive stops (by time) that all have pins */
  stops: Stop[];
  /** Identity of this request — skip it for a while after a failure */
  key: string;
  /** How every leg of the chain is travelled */
  kind: RoutedKind;
}

/**
 * Runs of pinned stops joined by legs travelled the same way, per day, where at least one leg has no
 * (or a stale) saved route. Only what the router in use can work out is listed: drives always, walks
 * and treks when it routes on foot.
 */
export function missingChains(days: Day[], router: Router = ROUTER): RoadChain[] {
  const out: RoadChain[] = [];
  const most = PROVIDERS[router.kind].maxPoints;
  days.forEach((d, i) => {
    const stops = sortStops(going(d.stops));
    let run: Stop[] = [];
    let kind: RoutedKind = "drive";
    const flush = () => {
      // The router takes so many points at a time. A longer run goes in pieces, each starting at the first leg
      // that still has no route: cut at the limit from the start, the legs past the 25th stop were never asked for.
      const from = run.findIndex((s, j) => j < run.length - 1 && !roadFor(s, run[j + 1]));
      if (run.length >= 2 && from >= 0) {
        const piece = run.slice(from, from + most);
        out.push({ day: i + 1, stops: piece, key: piece.map((s, j) => (j < piece.length - 1 ? roadKey(s, piece[j + 1]) : s.id)).join(";") + (kind === "drive" ? "" : `;${kind}`), kind });
      }
      run = [];
    };
    for (const s of stops) {
      if (!s.coords) {
        flush();
        continue;
      }
      const prev = run[run.length - 1];
      if (prev) {
        // A flight, train or boat, a leg this router cannot do, or a change of kind ends the chain:
        // the stop it reaches starts the next one
        const next = legKind(prev, s);
        const sendable = isRouted(next) && canRoute(next, router);
        if (!sendable || (run.length >= 2 && next !== kind)) flush();
        if (sendable) {
          if (!run.length) run.push(prev);
          kind = next;
        }
      }
      run.push(s);
    }
    flush();
    // The way from where the group slept to the day's first stop (MAP-9)
    const from = i ? morningFrom(days, i) : null;
    const to = from && firstPinned(stops);
    if (!from || !to || roadFor(from, to)) return;
    const way = legKind(from, to);
    if (isRouted(way) && canRoute(way, router)) out.push({ day: i + 1, stops: [from, to], key: roadKey(from, to) + (way === "drive" ? "" : `;${way}`), kind: way });
  });
  return out;
}

const firstPinned = (sorted: Stop[]): Stop | null => sorted.find((s) => s.coords) ?? null;

/** Closer than this, the night's place and the morning's first stop are one: nothing to drive, draw or count */
const SAME_PLACE_KM = 1;

/**
 * The stop a day sets out from when that is not its own first one: where the group slept the night before (nightStop; on
 * the last day before that has any pin), if the day's first pin is somewhere else. Null when they are the same place.
 */
export function morningFrom(days: Pick<Day, "stops">[], dayIdx: number): Stop | null {
  const first = firstPinned(sortStops(going(days[dayIdx]?.stops ?? [])));
  if (!first) return null;
  for (let i = dayIdx - 1; i >= 0; i--) {
    const last = nightStop(days[i]);
    if (last) return haversineKm(last.coords!, first.coords!) >= SAME_PLACE_KM ? last : null;
  }
  return null;
}

/** One drive per leg of the chain, from an OSRM /route response. */
export function legsFromOsrm(chain: Stop[], res: unknown): { stopId: string; road: RoadLeg }[] {
  const r = res as {
    code?: string;
    routes?: { geometry?: string; legs?: { distance: number; duration: number }[] }[];
    waypoints?: { location: [number, number] }[];
  };
  const route = r.routes?.[0];
  if (r.code !== "Ok" || !route?.geometry || !route.legs || route.legs.length !== chain.length - 1) throw new Error(`No road route (${r.code ?? "bad reply"})`);
  const line = decodePolyline(route.geometry);
  // split the drive at the vertex nearest each snapped stop, walking forward
  const cuts = [0];
  let from = 0;
  for (let w = 1; w < chain.length - 1; w++) {
    const loc = r.waypoints?.[w]?.location;
    const target = loc ? { lat: loc[1], lng: loc[0] } : chain[w].coords!;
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
  return route.legs.map((leg, i) => {
    const part = line.slice(cuts[i], cuts[i + 1] + 1);
    const pts = part.length >= 2 ? part : [chain[i].coords!, chain[i + 1].coords!];
    return {
      stopId: chain[i].id,
      road: {
        key: roadKey(chain[i], chain[i + 1]),
        km: Math.round(leg.distance / 100) / 10 >= 10 ? Math.round(leg.distance / 1000) : Math.round(leg.distance / 100) / 10,
        minutes: Math.max(1, Math.round(leg.duration / 60 / 5) * 5 || Math.round(leg.duration / 60)),
        line: encodePolyline(simplify(pts)),
      },
    };
  });
}

/** The kind every leg of a chain is travelled by (missingChains makes chains of one kind). */
function chainKind(chain: Stop[]): RoutedKind {
  const kind = chain.length >= 2 ? legKind(chain[0], chain[1]) : "drive";
  return isRouted(kind) ? kind : "drive";
}

/** The address asked for a chain of stops. */
export function chainUrl(chain: Stop[], router: Router = ROUTER): string {
  return PROVIDERS[router.kind].ask(
    router,
    chain.map((s) => s.coords!),
    chainKind(chain),
  ).url;
}

/**
 * Asks the router for a chain: one saved leg per pair of stops. Goes through lib/routing (one request at a
 * time per server, a time limit, waiting when told to slow down). Throws when there is no route to save.
 */
export async function fetchChain(chain: Stop[], signal?: AbortSignal, router: Router = ROUTER): Promise<{ stopId: string; road: RoadLeg }[]> {
  const out = await routeChain(chain, chainKind(chain), router, { signal });
  if (!out.ok) throw new Error(`${out.message}${out.detail ? ` (${out.detail})` : ""}`);
  return out.roads;
}

/** Saves fetched roads onto the stops they start from — only where the stops still match. */
export function applyRoads(days: Day[], roads: { stopId: string; road: RoadLeg }[]): Day[] {
  const byId = new Map(roads.map((r) => [r.stopId, r.road]));
  /** For the last stop of a day: the first one of the day it sets out for */
  const over = new Map(days.flatMap((d, i) => {
    const from = i ? morningFrom(days, i) : null;
    return from ? [[from.id, firstPinned(sortStops(going(d.stops)))!] as const] : [];
  }));
  return days.map((d) => {
    const sorted = sortStops(going(d.stops));
    let changed = false;
    const stops = d.stops.map((s) => {
      const road = byId.get(s.id);
      if (!road) return s;
      const next = over.get(s.id) ?? sorted[sorted.findIndex((x) => x.id === s.id) + 1];
      if (!next?.coords || !s.coords || roadKey(s, next) !== road.key || (road.kind ?? "drive") !== legKind(s, next)) return s;
      changed = true;
      return { ...s, road };
    });
    return changed ? { ...d, stops } : d;
  });
}

/** The day's way as points: road shapes where saved, straight hops elsewhere. */
export function dayLine(stops: Stop[]): LatLng[] {
  return dayLineWithStops(stops).line;
}

/** dayLine plus where each pinned stop sits on it (index into line, by stop id). */
export function dayLineWithStops(stops: Stop[]): { line: LatLng[]; at: Record<string, number> } {
  const sorted = sortStops(going(stops)).filter((s) => s.coords);
  const line: LatLng[] = [];
  const at: Record<string, number> = {};
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    if (!line.length) line.push(a.coords!);
    at[a.id] = line.length - 1;
    const b = sorted[i + 1];
    if (!b) break;
    // A road saved before the leg became a flight or a walk is not that leg's shape (roadFor checks)
    const road = roadFor(a, b);
    if (road) line.push(...decodePolyline(road.line).slice(1));
    else line.push(b.coords!);
  }
  return { line, at };
}

export interface DayLeg {
  from: string;
  to: string;
  /** Null when the plan doesn't say: taken as a drive */
  mode: TravelMode | null;
  /** Not a drive: drawn dashed, never along a road */
  dashed: boolean;
  /** A drive whose road isn't known (yet): the line is straight, so it is drawn as the guess it is */
  guess?: boolean;
  line: LatLng[];
}

/**
 * The day's way leg by leg, for the map: a drive follows its saved road (a straight hop until one is saved);
 * a flight is a gentle curve; a train and a boat are straight; a walk follows its saved path when a server
 * routed it on foot, else it is straight. Everything but a drive is drawn dashed.
 */
export function dayLegs(stops: Stop[]): DayLeg[] {
  const sorted = sortStops(going(stops)).filter((s) => s.coords);
  return sorted.slice(1).map((b, i) => legLine(sorted[i], b));
}

/** One leg as it is drawn */
export function legLine(a: Stop, b: Stop): DayLeg {
  const mode = legMode(a, b);
  const drive = isRoadMode(mode);
  // A walk or trek routed on foot follows its path, and stays dashed
  const road = roadFor(a, b);
  const line = road ? [a.coords!, ...decodePolyline(road.line).slice(1)] : mode === "flight" ? arcLine(a.coords!, b.coords!) : [a.coords!, b.coords!];
  return { from: a.id, to: b.id, mode, dashed: !drive, ...(drive && !road && haversineKm(a.coords!, b.coords!) > 0.3 ? { guess: true } : {}), line };
}

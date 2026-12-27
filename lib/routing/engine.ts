import { ROUTER, encodePolyline, roadKey, simplify, type Router, type RouterKind } from "../roads";
import type { LatLng, RoadLeg, Stop } from "../types";
import { climbOf, hikeSeconds, packProfile } from "./estimate";
import { createPoliteHttp, type HttpFailure, type PoliteHttp } from "./http";
import { ors } from "./ors";
import { osrm } from "./osrm";
import { RouteError, fail, type Ask, type MatrixOutcome, type OrderOutcome, type ProviderSpec, type RouteFailure, type RouteOutcome, type RoutedKind, type RoutedPath } from "./types";
import { valhalla } from "./valhalla";

/**
 * The routing engine: asks the route server in use (lib/roads.ts ROUTER, the one setting) through the
 * polite queue, and gives back either real routes or a plain "could not route". It never returns a
 * made-up line: when no server answers, the caller falls back to the estimates in lib/geo.ts, which
 * are always labelled as estimates.
 */

/** How each kind of route server is asked and read. */
export const PROVIDERS: Record<RouterKind, ProviderSpec> = { osrm, valhalla, ors };

/** One queue for the whole app, so two screens never ask the same server at once. */
const sharedHttp = createPoliteHttp();

export interface EngineOptions {
  signal?: AbortSignal;
  /** For tests */
  http?: PoliteHttp;
}

/** True when this server can work out this kind of leg (the car-only server cannot do a trek). */
export function canRoute(kind: RoutedKind, router: Router = ROUTER): boolean {
  return !!router.url && PROVIDERS[router.kind].kinds.includes(kind);
}

async function send(spec: ProviderSpec, ask: Ask, opts: EngineOptions): Promise<{ ok: true; json: unknown } | RouteFailure> {
  const res = await (opts.http ?? sharedHttp).send({ ...ask, signal: opts.signal }, { minGapMs: spec.minGapMs });
  if (res.ok) return res;
  return failureOf(spec, res);
}

function failureOf(spec: ProviderSpec, res: HttpFailure): RouteFailure {
  if (res.reason !== "http") return fail(res.reason, { retryAfterMs: res.retryAfterMs });
  // A wrong key, a key over its allowance, or a caller the server does not let in
  if (res.status === 401 || res.status === 403) return fail("refused", { detail: `HTTP ${res.status}` });
  const why = spec.whyNot(res.status ?? 0, res.json);
  return fail(why.reason, { detail: why.detail ?? `HTTP ${res.status}` });
}

function ready(points: LatLng[], kind: RoutedKind, router: Router): ProviderSpec | RouteFailure {
  if (!router.url) return fail("not-configured");
  const spec = PROVIDERS[router.kind];
  if (!spec.kinds.includes(kind)) return fail("not-supported");
  if (points.length < 2 || points.length > spec.maxPoints) return fail("bad-reply", { detail: `${points.length} points in one request` });
  return spec;
}

const isFailure = (x: ProviderSpec | RouteFailure): x is RouteFailure => "ok" in x;

function reading<T>(fn: () => T): T | RouteFailure {
  try {
    return fn();
  } catch (e) {
    return e instanceof RouteError ? fail(e.reason, { detail: e.detail }) : fail("bad-reply", { detail: String(e) });
  }
}

const real = (p: RoutedPath) => p.line.length >= 2 && Number.isFinite(p.metres) && Number.isFinite(p.seconds) && p.metres >= 0 && p.seconds >= 0 && p.line.every((q) => Number.isFinite(q.lat) && Number.isFinite(q.lng));

/**
 * Routes through the points in order, one leg per pair of neighbours. A walk or a trek also gets its
 * climb, descent and height profile when the server has height data; a route without them is still a route.
 */
export async function routePoints(points: LatLng[], kind: RoutedKind, router: Router = ROUTER, opts: EngineOptions = {}): Promise<RouteOutcome> {
  const spec = ready(points, kind, router);
  if (isFailure(spec)) return spec;
  const res = await send(spec, spec.ask(router, points, kind), opts);
  if (!res.ok) return res;
  const legs = reading(() => spec.read(res.json, points, kind));
  if (!Array.isArray(legs)) return legs;
  if (legs.length !== points.length - 1 || !legs.every(real)) return fail("bad-reply", { detail: "a leg that is not a line" });
  if ((kind === "walk" || kind === "hike") && spec.askHeight && spec.readHeight) {
    for (const leg of legs) {
      if (leg.profile) continue;
      const h = await send(spec, spec.askHeight(router, leg), opts);
      if (!h.ok) {
        if (h.reason === "stopped") return h;
        break; // no heights today: the route still stands, without a climb
      }
      const profile = reading(() => spec.readHeight!(h.json));
      if (Array.isArray(profile) && profile.length >= 2) Object.assign(leg, { profile, ...climbOf(profile) });
    }
  }
  return { ok: true, provider: router.kind, kind, legs };
}

/** Travel time and distance between every pair of points, from the server's matrix. */
export async function matrixFor(points: LatLng[], kind: RoutedKind, router: Router = ROUTER, opts: EngineOptions = {}): Promise<MatrixOutcome> {
  const spec = ready(points, kind, router);
  if (isFailure(spec)) return spec;
  if (!spec.askMatrix || !spec.readMatrix) return fail("not-supported");
  const res = await send(spec, spec.askMatrix(router, points, kind), opts);
  if (!res.ok) return res;
  const m = reading(() => spec.readMatrix!(res.json, points.length));
  return "ok" in m ? m : { ok: true, provider: router.kind, ...m };
}

/** The server's own best visiting order: the first and last point stay, the ones between are ordered. */
export async function bestOrder(points: LatLng[], kind: RoutedKind, router: Router = ROUTER, opts: EngineOptions = {}): Promise<OrderOutcome> {
  const spec = ready(points, kind, router);
  if (isFailure(spec)) return spec;
  if (!spec.askOrder || !spec.readOrder) return fail("not-supported");
  const res = await send(spec, spec.askOrder(router, points, kind), opts);
  if (!res.ok) return res;
  const o = reading(() => spec.readOrder!(res.json, points.length));
  return "ok" in o ? o : { ok: true, provider: router.kind, ...o };
}

/**
 * A routed leg as it is saved on the stop it starts from (Stop.road): keyed by both ends
 * (roadKey), with its kind and the server that answered. km and minutes are rounded the way
 * saved roads always were; m and s are exact. A trek's time is the walking rule's (estimate.ts),
 * worked out from the routed distance and climb: route servers assume a fit walker at sea level.
 */
export function savedLeg(a: Stop, b: Stop, path: RoutedPath, kind: RoutedKind, by: RouterKind): RoadLeg {
  const seconds = kind === "hike" ? hikeSeconds({ metres: path.metres, profile: path.profile, climb: path.climb, descent: path.descent }) : path.seconds;
  const km = path.metres / 1000;
  return {
    key: roadKey(a, b),
    km: Math.round(km * 10) / 10 >= 10 ? Math.round(km) : Math.round(km * 10) / 10,
    minutes: Math.max(1, Math.round(seconds / 60 / 5) * 5 || Math.round(seconds / 60)),
    line: encodePolyline(simplify(path.line)),
    ...(kind !== "drive" ? { kind } : {}),
    ...(by !== "osrm" ? { by } : {}),
    m: Math.round(path.metres),
    s: Math.round(seconds),
    ...(path.climb !== undefined ? { up: Math.round(path.climb) } : {}),
    ...(path.descent !== undefined ? { down: Math.round(path.descent) } : {}),
    ...(path.profile && path.profile.length >= 2 ? { profile: packProfile(path.profile) } : {}),
  };
}

export type ChainOutcome = { ok: true; roads: { stopId: string; road: RoadLeg }[] } | RouteFailure;

/** Routes a run of pinned stops that are all travelled the same way, and returns one leg per pair, ready to save. */
export async function routeChain(chain: Stop[], kind: RoutedKind, router: Router = ROUTER, opts: EngineOptions = {}): Promise<ChainOutcome> {
  if (chain.some((s) => !s.coords)) return fail("bad-reply", { detail: "a stop without a pin" });
  const out = await routePoints(
    chain.map((s) => s.coords!),
    kind,
    router,
    opts,
  );
  if (!out.ok) return out;
  return { ok: true, roads: out.legs.map((path, i) => ({ stopId: chain[i].id, road: savedLeg(chain[i], chain[i + 1], path, kind, out.provider) })) };
}

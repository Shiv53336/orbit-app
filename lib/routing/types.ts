import type { Router, RouterKind } from "../roads";
import type { LatLng } from "../types";

/**
 * Shapes shared by everything in lib/routing. All distances are metres, all times seconds
 * (the screens turn them into km or miles and "3 h 20 min").
 */

/** Legs a route server works out. */
export const ROUTED_KINDS = ["drive", "walk", "hike", "cycle"] as const;
/**
 * Legs that are never sent to a route server: the line is drawn straight (curved for a flight) and the time
 * comes from the plan. A bus follows the road, so it is a drive (lib/travel.ts).
 */
export const PLAN_KINDS = ["flight", "train", "boat"] as const;

export type RoutedKind = (typeof ROUTED_KINDS)[number];
export type PlanKind = (typeof PLAN_KINDS)[number];
export type LegKind = RoutedKind | PlanKind;

/** One sample of a height profile: metres along the line, metres above sea level. */
export interface ProfilePoint {
  at: number;
  height: number;
}

/** One leg as a route server answered it. */
export interface RoutedPath {
  line: LatLng[];
  metres: number;
  seconds: number;
  /** Walk and hike only, when the server has height data: metres climbed and descended, and heights along the line */
  climb?: number;
  descent?: number;
  profile?: ProfilePoint[];
}

export type FailReason =
  | "not-configured" // no route server is set up
  | "not-supported" // this server cannot do this kind of leg (the car-only server asked for a trek)
  | "offline" // the request never reached the server
  | "timeout" // no answer within the time limit
  | "busy" // the server asked us to slow down, or is resting after repeated failures
  | "refused" // wrong or missing key, or over the daily allowance
  | "no-route" // the server answered: there is no way between these places
  | "bad-reply" // an answer Orbit cannot read
  | "stopped"; // the caller cancelled

/** "Could not route". Never a line. */
export interface RouteFailure {
  ok: false;
  reason: FailReason;
  /** Plain words, fit to show */
  message: string;
  /** The server's own words, for logs only */
  detail?: string;
  /** When it is worth asking again */
  retryAfterMs?: number;
}

export interface RouteSuccess {
  ok: true;
  provider: RouterKind;
  kind: RoutedKind;
  /** legs[i] runs from point i to point i + 1 */
  legs: RoutedPath[];
}

export type RouteOutcome = RouteSuccess | RouteFailure;

export interface MatrixSuccess {
  ok: true;
  provider: RouterKind;
  /** seconds[i][j] from point i to point j; null where there is no way */
  seconds: (number | null)[][];
  metres: (number | null)[][];
}

export type MatrixOutcome = MatrixSuccess | RouteFailure;

export interface OrderSuccess {
  ok: true;
  provider: RouterKind;
  /** The points' indexes in the best visiting order; the first and last keep their place */
  order: number[];
  metres: number;
  seconds: number;
}

export type OrderOutcome = OrderSuccess | RouteFailure;

/** What the engine sends: an address, and for POST a JSON body. */
export interface Ask {
  url: string;
  body?: unknown;
  headers?: Record<string, string>;
}

/**
 * One kind of route server (lib/roads.ts ROUTER_KINDS): how it is asked and how its reply is read.
 * Every kind answers in the same shape. `read*` throw RouteError for a reply that is not a route.
 */
export interface ProviderSpec {
  kinds: readonly RoutedKind[];
  /** Most points in one request */
  maxPoints: number;
  /** Pause between two requests to this server */
  minGapMs: number;
  ask(router: Router, points: LatLng[], kind: RoutedKind): Ask;
  /** legs[i] runs from point i to point i + 1 */
  read(reply: unknown, points: LatLng[], kind: RoutedKind): RoutedPath[];
  /** What an error answer (HTTP 4xx or 5xx with a body) means */
  whyNot(status: number, reply: unknown): { reason: FailReason; detail?: string };
  /** Heights along a line, where the route reply does not carry them */
  askHeight?(router: Router, path: RoutedPath): Ask;
  readHeight?(reply: unknown): ProfilePoint[];
  /** Travel time and distance between every pair of points */
  askMatrix?(router: Router, points: LatLng[], kind: RoutedKind): Ask;
  readMatrix?(reply: unknown, n: number): { seconds: (number | null)[][]; metres: (number | null)[][] };
  /** The server's own best visiting order (first and last stay put) */
  askOrder?(router: Router, points: LatLng[], kind: RoutedKind): Ask;
  readOrder?(reply: unknown, n: number): { order: number[]; metres: number; seconds: number };
}

/** Thrown by a reader, caught by the engine: it becomes a RouteFailure, never a line. */
export class RouteError extends Error {
  constructor(
    public reason: FailReason,
    public detail?: string,
  ) {
    super(detail ?? reason);
  }
}

const MESSAGES: Record<FailReason, string> = {
  "not-configured": "No route server is set up.",
  "not-supported": "The route server cannot plan this kind of leg.",
  offline: "Could not reach the route server.",
  timeout: "The route server took too long to answer.",
  busy: "The route server is busy. Orbit will try again later.",
  refused: "The route server refused the request.",
  "no-route": "No route found between these places.",
  "bad-reply": "The route server sent an answer Orbit could not read.",
  stopped: "Stopped.",
};

export function fail(reason: FailReason, extra: { detail?: string; retryAfterMs?: number } = {}): RouteFailure {
  return { ok: false, reason, message: MESSAGES[reason], ...(extra.detail ? { detail: extra.detail } : {}), ...(extra.retryAfterMs ? { retryAfterMs: extra.retryAfterMs } : {}) };
}

export const isRouted = (kind: LegKind): kind is RoutedKind => (ROUTED_KINDS as readonly string[]).includes(kind);

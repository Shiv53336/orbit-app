/**
 * Orbit's routing engine: everything a screen needs, in one import.
 *
 * Which server: lib/roads.ts ROUTER, from NEXT_PUBLIC_ROUTER_URL ("valhalla+https://…", "ors+https://…",
 * or a plain address for OSRM) and NEXT_PUBLIC_ROUTER_KEY. Nothing else reads the setting.
 *
 * Saving routes with the trip is unchanged for callers: missingChains(days) → fetchChain(chain.stops)
 * → applyRoads(days, roads), all in lib/roads.ts (components/trip/useRoadRoutes.ts already does this).
 * With a server that routes on foot, walks and treks now come back too, with climb and a profile.
 *
 *   legKind(a, b)                 how the leg from stop a to b is travelled: drive, walk, hike, cycle, flight, train, boat
 *   legBetween(a, b) (lib/geo.ts) km, minutes (the organiser's Stop.legTime wins), climb, and whether it is a guess
 *   roadFor(a, b) (lib/roads.ts)  the saved leg: m, s, up, down, profile → unpackProfile(road.profile)
 *   routePoints(points, kind)     ask the server directly: { ok: true, legs } or { ok: false, reason, message }
 *   matrixFor / bestOrder         the server's time matrix, and its own best order (Valhalla)
 *   checkDay(stops, legs, opts)   does the day fit: pure data and sentences
 *   dayFit(day.stops)             what the screens use: the same check, silent wherever a time is only a guess (fit.ts)
 *   dayTiming(day.stops)          the same from a trip's stops; asks the matrix when a better order is possible
 *
 * Distances are metres and times seconds wherever this folder returns them; the timing check speaks minutes.
 */
export { ROUTED_KINDS, PLAN_KINDS, isRouted, type LegKind, type RoutedKind, type PlanKind, type RoutedPath, type ProfilePoint, type RouteOutcome, type RouteFailure, type FailReason, type MatrixOutcome, type OrderOutcome } from "./types";
export { legKind, legKindOfMode, KIND_PHRASE } from "./kinds";
export { PROVIDERS, canRoute, routePoints, routeChain, matrixFor, bestOrder, savedLeg, type EngineOptions, type ChainOutcome } from "./engine";
export { HIKE_RULE, hikeSeconds, climbOf, altitudeFromText, metresBetween, packProfile, unpackProfile } from "./estimate";
export { checkDay, suggestOrder, dayInput, dayTiming, span, spanWords, NOTICE_MIN, MIN_SAVING_MIN, MAX_MOVABLE, type TimingStop, type TimingLeg, type TimingOptions, type DayTiming, type StopTiming, type LegTiming, type OrderSuggestion, type DayInput } from "./timing";
export { fitInput, dayFit, canReorder, fitWithOrder, inNewOrder, backToOrder } from "./fit";
export { createPoliteHttp, MANNERS, type PoliteHttp, type Manners } from "./http";

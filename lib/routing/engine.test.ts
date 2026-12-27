import { describe, expect, it } from "vitest";
import { decodePolyline, encodePolyline, roadKey, type Router } from "../roads";
import type { Stop } from "../types";
import { bestOrder, canRoute, matrixFor, routeChain, routePoints, savedLeg } from "./engine";
import { hikeSeconds, unpackProfile } from "./estimate";
import type { HttpRequest, HttpResult, PoliteHttp } from "./http";

const PHAKDING = { lat: 27.7402, lng: 86.7128 };
const MONJO = { lat: 27.7711, lng: 86.7226 };
const NAMCHE = { lat: 27.8069, lng: 86.714 };

const VALHALLA: Router = { kind: "valhalla", url: "https://routes.example.com", key: "k" };
const OSRM: Router = { kind: "osrm", url: "https://router.project-osrm.org" };

/** Answers in order, and remembers what was asked. */
function fakeHttp(answers: HttpResult[]) {
  const asked: HttpRequest[] = [];
  const gaps: (number | undefined)[] = [];
  const http: PoliteHttp = {
    send: async (req, manners) => {
      asked.push(req);
      gaps.push(manners?.minGapMs);
      return answers.shift() ?? { ok: false, reason: "offline" };
    },
  };
  return { http, asked, gaps };
}

const ok = (json: unknown): HttpResult => ({ ok: true, status: 200, json });
const leg = (pts: { lat: number; lng: number }[], km: number, time: number) => ({ summary: { length: km, time }, shape: encodePolyline(pts, 6) });
const trip = (...legs: unknown[]) => ({ trip: { status: 0, legs, summary: { length: 1, time: 1 } } });
const heights = (...h: [number, number][]) => ({ range_height: h });

describe("routing through the points", () => {
  it("a trek comes back with its line, metres, seconds, climb, descent and height profile", async () => {
    const f = fakeHttp([
      ok(trip(leg([PHAKDING, MONJO], 4.318, 3541), leg([MONJO, NAMCHE], 6.704, 6102))),
      ok(heights([0, 2610], [2000, 2700], [3000, 2680], [4318, 2830])),
      ok(heights([0, 2830], [3000, 2790], [6704, 3440])),
    ]);
    const out = await routePoints([PHAKDING, MONJO, NAMCHE], "hike", VALHALLA, { http: f.http });
    expect(out.ok && out.provider).toBe("valhalla");
    if (!out.ok) return;
    expect(out.legs.map((l) => [Math.round(l.metres), l.seconds, l.climb, l.descent, l.profile?.length])).toEqual([
      [4318, 3541, 240, 20, 4],
      [6704, 6102, 650, 40, 3],
    ]);
    expect(f.asked.map((a) => a.url)).toEqual(["https://routes.example.com/route", "https://routes.example.com/height", "https://routes.example.com/height"]);
    // Orbit's own server gets a short pause, not the public server's second
    expect(f.gaps[0]).toBe(150);
  });

  it("a trek whose heights cannot be had is still a route, without a climb", async () => {
    const f = fakeHttp([ok(trip(leg([PHAKDING, MONJO], 4.318, 3541))), { ok: false, reason: "timeout" }]);
    const out = await routePoints([PHAKDING, MONJO], "hike", VALHALLA, { http: f.http });
    expect(out.ok && out.legs[0].line).toEqual([PHAKDING, MONJO]);
    expect(out.ok && out.legs[0].climb).toBeUndefined();
  });

  it("a drive does not ask for heights", async () => {
    const f = fakeHttp([ok(trip(leg([PHAKDING, MONJO], 12, 1500)))]);
    const out = await routePoints([PHAKDING, MONJO], "drive", VALHALLA, { http: f.http });
    expect(out.ok && out.legs[0].profile).toBeUndefined();
    expect(f.asked).toHaveLength(1);
  });

  it("the car-only server is never asked for a walk or a trek", async () => {
    const f = fakeHttp([]);
    expect(await routePoints([PHAKDING, MONJO], "hike", OSRM, { http: f.http })).toMatchObject({ ok: false, reason: "not-supported", message: "The route server cannot plan this kind of leg." });
    expect(f.asked).toHaveLength(0);
    expect(canRoute("hike", OSRM)).toBe(false);
    expect(canRoute("drive", OSRM)).toBe(true);
    expect(canRoute("hike", VALHALLA)).toBe(true);
    expect(canRoute("walk", { kind: "ors", url: "https://api.openrouteservice.org" })).toBe(true);
  });

  it.each([
    [{ ok: false, reason: "offline" } as HttpResult, "offline", "Could not reach the route server."],
    [{ ok: false, reason: "timeout" } as HttpResult, "timeout", "The route server took too long to answer."],
    [{ ok: false, reason: "busy", retryAfterMs: 300_000 } as HttpResult, "busy", "The route server is busy. Orbit will try again later."],
    [{ ok: false, reason: "http", status: 403, json: {} } as HttpResult, "refused", "The route server refused the request."],
    [{ ok: false, reason: "http", status: 400, json: { error_code: 442, error: "No path could be found for input" } } as HttpResult, "no-route", "No route found between these places."],
    [{ ok: false, reason: "bad-reply", status: 200 } as HttpResult, "bad-reply", "The route server sent an answer Orbit could not read."],
    [{ ok: true, status: 200, json: { hello: "world" } } as HttpResult, "bad-reply", "The route server sent an answer Orbit could not read."],
    [{ ok: false, reason: "stopped" } as HttpResult, "stopped", "Stopped."],
  ])("could not route: %#", async (answer, why, message) => {
    const out = await routePoints([PHAKDING, MONJO], "drive", VALHALLA, { http: fakeHttp([answer]).http });
    expect(out).toMatchObject({ ok: false, reason: why, message });
    // never a line
    expect("legs" in out).toBe(false);
  });

  it("a reply whose line is one point or whose numbers are not numbers is refused, not drawn", async () => {
    const one = await routePoints([PHAKDING, MONJO], "drive", VALHALLA, { http: fakeHttp([ok(trip(leg([PHAKDING], 1, 60)))]).http });
    expect(one).toMatchObject({ ok: false, reason: "bad-reply" });
    const nan = await routePoints([PHAKDING, MONJO], "drive", VALHALLA, { http: fakeHttp([ok(trip(leg([PHAKDING, MONJO], Number.NaN, 60)))]).http });
    expect(nan).toMatchObject({ ok: false, reason: "bad-reply" });
  });

  it("says when no server is set up, and refuses too many points in one request", async () => {
    expect(await routePoints([PHAKDING, MONJO], "drive", { kind: "valhalla", url: "" })).toMatchObject({ ok: false, reason: "not-configured" });
    const many = Array.from({ length: 30 }, (_, i) => ({ lat: 27 + i / 100, lng: 86 }));
    expect(await routePoints(many, "drive", VALHALLA, { http: fakeHttp([]).http })).toMatchObject({ ok: false, reason: "bad-reply" });
  });
});

describe("matrix and best order", () => {
  it("uses the server's matrix", async () => {
    const f = fakeHttp([ok({ sources_to_targets: [[{ time: 0, distance: 0 }, { time: 600, distance: 5 }], [{ time: 660, distance: 5.2 }, { time: 0, distance: 0 }]] })]);
    const m = await matrixFor([PHAKDING, MONJO], "drive", VALHALLA, { http: f.http });
    expect(m).toEqual({ ok: true, provider: "valhalla", seconds: [[0, 600], [660, 0]], metres: [[0, 5000], [5200, 0]] });
  });

  it("uses Valhalla's optimized route, and says so when a server has none", async () => {
    const f = fakeHttp([ok({ trip: { status: 0, legs: [], locations: [{ original_index: 0 }, { original_index: 2 }, { original_index: 1 }, { original_index: 3 }], summary: { time: 5400, length: 61.5 } } })]);
    expect(await bestOrder([PHAKDING, MONJO, NAMCHE, PHAKDING], "drive", VALHALLA, { http: f.http })).toEqual({ ok: true, provider: "valhalla", order: [0, 2, 1, 3], metres: 61_500, seconds: 5400 });
    expect(await bestOrder([PHAKDING, MONJO, NAMCHE], "drive", OSRM, { http: fakeHttp([]).http })).toMatchObject({ ok: false, reason: "not-supported" });
  });
});

describe("a routed leg, ready to save with the trip", () => {
  const a: Stop = { id: "a", time: "08:00", place: "Phakding", note: "", coords: PHAKDING };
  const b: Stop = { id: "b", time: "14:00", place: "Trek to Namche Bazaar", note: "", coords: NAMCHE };
  const profile = [
    { at: 0, height: 2610 },
    { at: 5000, height: 2800 },
    { at: 11000, height: 3440 },
  ];

  it("is keyed by both ends, with kind, server, exact metres and seconds, climb and profile", () => {
    const road = savedLeg(a, b, { line: [PHAKDING, MONJO, NAMCHE], metres: 11_022, seconds: 9644, climb: 830, descent: 0, profile }, "hike", "valhalla");
    const rule = hikeSeconds({ metres: 11_022, profile });
    expect(road).toMatchObject({ key: roadKey(a, b), kind: "hike", by: "valhalla", km: 11, m: 11_022, s: rule, up: 830, down: 0 });
    // a trek's time is the walking rule's, not the server's fit walker at sea level
    expect(rule).toBeGreaterThan(9644);
    expect(road.minutes).toBe(Math.round(rule / 60 / 5) * 5);
    expect(decodePolyline(road.line)).toHaveLength(3);
    expect(unpackProfile(road.profile)).toEqual(profile);
  });

  it("a car drive from the old server is saved the way it always was, plus exact numbers", () => {
    const road = savedLeg(a, b, { line: [PHAKDING, NAMCHE], metres: 91_234.5, seconds: 6300.4 }, "drive", "osrm");
    expect(road).toEqual({ key: roadKey(a, b), km: 91, minutes: 105, line: encodePolyline([PHAKDING, NAMCHE]), m: 91_235, s: 6300 });
  });

  it("routeChain gives one saved leg per pair of stops, or the reason there is none", async () => {
    const mid: Stop = { id: "m", time: "11:00", place: "Trek to Monjo", note: "", coords: MONJO };
    const f = fakeHttp([ok(trip(leg([PHAKDING, MONJO], 4.3, 3500), leg([MONJO, NAMCHE], 6.7, 6100))), { ok: false, reason: "offline" }]);
    const out = await routeChain([a, mid, b], "hike", VALHALLA, { http: f.http });
    expect(out.ok && out.roads.map((r) => [r.stopId, r.road.key, r.road.kind, r.road.by])).toEqual([
      ["a", roadKey(a, mid), "hike", "valhalla"],
      ["m", roadKey(mid, b), "hike", "valhalla"],
    ]);
    expect(await routeChain([a, b], "hike", VALHALLA, { http: fakeHttp([{ ok: false, reason: "timeout" }]).http })).toMatchObject({ ok: false, reason: "timeout" });
    expect(await routeChain([a, { ...b, coords: null }], "hike", VALHALLA, { http: fakeHttp([]).http })).toMatchObject({ ok: false, reason: "bad-reply" });
  });
});

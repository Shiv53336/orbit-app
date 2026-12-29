import { describe, expect, it } from "vitest";
import { dayRoute, legBetween } from "./geo";
import { applyRoads, dayLine, dayLineWithStops, decodePolyline, encodePolyline, legsFromOsrm, missingChains, roadFor, roadKey, simplify } from "./roads";
import type { Day, Stop } from "./types";

const HYD = { lat: 21.145, lng: 79.0867 };
const KAL = { lat: 20.425, lng: 79.097 };
const SRI = { lat: 19.8326, lng: 79.4686 };

const stop = (id: string, time: string, coords: Stop["coords"], extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", coords, ...extra });

describe("polyline", () => {
  it("round-trips Google's example", () => {
    const pts = [
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ];
    const s = encodePolyline(pts);
    expect(s).toBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(decodePolyline(s)).toEqual(pts);
  });

  it("simplify drops points on a straight line, keeps the bends", () => {
    const line = [0, 1, 2, 3, 4].map((i) => ({ lat: 16 + i * 0.01, lng: 78 }));
    expect(simplify(line)).toHaveLength(2);
    const bend = [{ lat: 19.76, lng: 78.6 }, { lat: 19.77, lng: 78.61 }, { lat: 19.78, lng: 78.6 }];
    expect(simplify(bend)).toHaveLength(3);
  });
});

describe("what to fetch", () => {
  const day = (stops: Stop[]): Day => ({ title: "", stops });

  it("chains pinned stops by time and breaks at a stop with no pin", () => {
    const days = [day([stop("c", "12:00", SRI), stop("a", "06:00", HYD), stop("b", "09:00", KAL)]), day([stop("x", "08:00", HYD), stop("y", "09:00", null), stop("z", "10:00", KAL)])];
    const chains = missingChains(days);
    expect(chains.map((c) => [c.day, c.stops.map((s) => s.id)])).toEqual([
      [1, ["a", "b", "c"]],
      // And the way from where Day 1 ended to where Day 2 starts (MAP-9)
      [2, ["c", "x"]],
    ]);
    // It is saved on the last stop of the evening before
    const road = { key: roadKey(days[0].stops[0], days[1].stops[0]), km: 180, minutes: 240, line: encodePolyline([SRI, HYD]) };
    const saved = applyRoads(days, [{ stopId: "c", road }]);
    expect(saved[0].stops.find((s) => s.id === "c")?.road).toEqual(road);
    expect(missingChains(saved).map((c) => c.day)).toEqual([1]);
  });

  it("a day with more pinned stops than the router takes is routed in pieces, to the last stop", () => {
    // 40 stops along a road, 10 minutes apart: the router takes 25 points at a time
    const many = Array.from({ length: 40 }, (_, i) => stop(`s${String(i).padStart(2, "0")}`, `${String(6 + Math.floor(i / 6)).padStart(2, "0")}:${String((i % 6) * 10).padStart(2, "0")}`, { lat: 17 + i * 0.01, lng: 78.4 }));
    let days = [day(many)];
    const first = missingChains(days)[0];
    expect(first.stops.map((s) => s.id)).toEqual(many.slice(0, 25).map((s) => s.id));
    // Save the routes for that piece, as the app does, and ask again
    const routed = (piece: Stop[]) => piece.slice(0, -1).map((s, j) => ({ stopId: s.id, road: { key: roadKey(s, piece[j + 1]), km: 1, minutes: 2, line: encodePolyline([s.coords!, piece[j + 1].coords!]) } }));
    days = applyRoads(days, routed(first.stops));
    const second = missingChains(days)[0];
    // It carries on from the last stop that has a route, not from the start again
    expect(second.stops[0].id).toBe("s24");
    expect(second.stops[second.stops.length - 1].id).toBe("s39");
    expect(second.key).not.toBe(first.key);
    days = applyRoads(days, routed(second.stops));
    expect(missingChains(days)).toEqual([]);
  });

  it("skips chains whose roads are all saved and current", () => {
    const a = stop("a", "06:00", HYD);
    const b = stop("b", "09:00", KAL);
    a.road = { key: roadKey(a, b), km: 90, minutes: 120, line: encodePolyline([HYD, KAL]) };
    expect(missingChains([day([a, b])])).toEqual([]);
    // moving b makes it stale
    const moved = { ...b, coords: { lat: 20.46, lng: 79.1 } };
    expect(roadFor(a, moved)).toBeNull();
    expect(missingChains([day([a, moved])])).toHaveLength(1);
  });
});

describe("OSRM reply", () => {
  const a = stop("a", "06:00", HYD);
  const b = stop("b", "09:00", KAL);
  const c = stop("c", "12:00", SRI);
  const mid = { lat: 20.76, lng: 79.05 };
  const mid2 = { lat: 20.16, lng: 79.3 };
  const res = {
    code: "Ok",
    routes: [{ geometry: encodePolyline([HYD, mid, KAL, mid2, SRI]), legs: [{ distance: 96_400, duration: 7_000 }, { distance: 117_000, duration: 9_100 }] }],
    waypoints: [{ location: [HYD.lng, HYD.lat] }, { location: [KAL.lng + 0.0001, KAL.lat] }, { location: [SRI.lng, SRI.lat] }],
  };

  it("splits the drive per leg at the snapped stops", () => {
    const legs = legsFromOsrm([a, b, c], res);
    expect(legs.map((l) => [l.stopId, l.road.km, l.road.minutes])).toEqual([
      ["a", 96, 115],
      ["b", 117, 150],
    ]);
    expect(decodePolyline(legs[0].road.line)).toEqual([HYD, mid, KAL]);
    expect(decodePolyline(legs[1].road.line)).toEqual([KAL, mid2, SRI]);
    expect(legs[0].road.key).toBe(roadKey(a, b));
  });

  it("rejects a failed route", () => {
    expect(() => legsFromOsrm([a, b], { code: "NoRoute" })).toThrow(/NoRoute/);
  });

  it("saves roads only onto stops that still match, and the map + legs use them", () => {
    const legs = legsFromOsrm([a, b, c], res);
    const days = applyRoads([{ title: "", stops: [a, b, c] }], legs);
    expect(days[0].stops.every((s, i) => i === 2 || !!s.road)).toBe(true);
    expect(dayLine(days[0].stops)).toEqual([HYD, mid, KAL, mid2, SRI]);
    expect(dayLineWithStops(days[0].stops).at).toEqual({ a: 0, b: 2, c: 4 });
    expect(legBetween(days[0].stops[0], days[0].stops[1])).toEqual({ km: 96, minutes: 115, estimated: false, road: true });
    expect(dayRoute(days[0].stops)).toMatchObject({ km: 213, minutes: 265, estimated: false });
    // a typed leg still wins
    const typed = { ...days[0].stops[0], legOverride: { km: 100, minutes: 120 } };
    expect(legBetween(typed, days[0].stops[1])).toEqual({ km: 100, minutes: 120, estimated: false });
    // a stop moved since the fetch: not applied
    const moved = applyRoads([{ title: "", stops: [a, { ...b, coords: { lat: 20.46, lng: 79.1 } }, c] }], legs);
    expect(moved[0].stops[0].road).toBeUndefined();
  });
});

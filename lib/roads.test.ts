import { describe, expect, it } from "vitest";
import { dayRoute, legBetween } from "./geo";
import { applyRoads, dayLine, dayLineWithStops, decodePolyline, encodePolyline, legsFromOsrm, missingChains, roadFor, roadKey, simplify } from "./roads";
import type { Day, Stop } from "./types";

const HYD = { lat: 17.385, lng: 78.4867 };
const KAL = { lat: 16.665, lng: 78.497 };
const SRI = { lat: 16.0726, lng: 78.8686 };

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
    const bend = [{ lat: 16, lng: 78 }, { lat: 16.01, lng: 78.01 }, { lat: 16.02, lng: 78 }];
    expect(simplify(bend)).toHaveLength(3);
  });
});

describe("what to fetch", () => {
  const day = (stops: Stop[]): Day => ({ title: "", stops });

  it("chains pinned stops by time and breaks at a stop with no pin", () => {
    const days = [day([stop("c", "12:00", SRI), stop("a", "06:00", HYD), stop("b", "09:00", KAL)]), day([stop("x", "08:00", HYD), stop("y", "09:00", null), stop("z", "10:00", KAL)])];
    const chains = missingChains(days);
    expect(chains.map((c) => [c.day, c.stops.map((s) => s.id)])).toEqual([[1, ["a", "b", "c"]]]);
  });

  it("skips chains whose roads are all saved and current", () => {
    const a = stop("a", "06:00", HYD);
    const b = stop("b", "09:00", KAL);
    a.road = { key: roadKey(a, b), km: 90, minutes: 120, line: encodePolyline([HYD, KAL]) };
    expect(missingChains([day([a, b])])).toEqual([]);
    // moving b makes it stale
    const moved = { ...b, coords: { lat: 16.7, lng: 78.5 } };
    expect(roadFor(a, moved)).toBeNull();
    expect(missingChains([day([a, moved])])).toHaveLength(1);
  });
});

describe("OSRM reply", () => {
  const a = stop("a", "06:00", HYD);
  const b = stop("b", "09:00", KAL);
  const c = stop("c", "12:00", SRI);
  const mid = { lat: 17.0, lng: 78.45 };
  const mid2 = { lat: 16.4, lng: 78.7 };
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
    const moved = applyRoads([{ title: "", stops: [a, { ...b, coords: { lat: 16.7, lng: 78.5 } }, c] }], legs);
    expect(moved[0].stops[0].road).toBeUndefined();
  });
});

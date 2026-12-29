import { describe, expect, it } from "vitest";
import { encodePolyline, type Router } from "../roads";
import { ors } from "./ors";
import { cutLine, osrm } from "./osrm";
import { RouteError } from "./types";
import { HIKING_OPTIONS, valhalla } from "./valhalla";

/**
 * Replies below are made up in the shape each server documents. They prove Orbit reads that shape;
 * they do not prove a live server sends it (outside hosts are blocked where this was built).
 */

const PHAKDING = { lat: 27.7402, lng: 86.7128 };
const MONJO = { lat: 27.7711, lng: 86.7226 };
const NAMCHE = { lat: 27.8069, lng: 86.714 };
const BEND = { lat: 27.756, lng: 86.7181 };

const reason = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof RouteError ? e.reason : "threw something else";
  }
  return "did not throw";
};

describe("Valhalla", () => {
  const router: Router = { kind: "valhalla", url: "https://routes.example.com", key: "orbit-key" };

  it("asks for a trek with the hiking options, and sends the key", () => {
    const ask = valhalla.ask(router, [PHAKDING, MONJO, NAMCHE], "hike");
    expect(ask.url).toBe("https://routes.example.com/route");
    expect(ask.headers).toEqual({ "X-Api-Key": "orbit-key" });
    expect(ask.body).toEqual({
      locations: [
        { lat: 27.7402, lon: 86.7128, type: "break" },
        { lat: 27.7711, lon: 86.7226, type: "break" },
        { lat: 27.8069, lon: 86.714, type: "break" },
      ],
      costing: "pedestrian",
      costing_options: { pedestrian: HIKING_OPTIONS },
      units: "kilometers",
      directions_type: "none",
    });
    expect(HIKING_OPTIONS.max_hiking_difficulty).toBe(6);
  });

  it("asks for a drive, a town walk and a cycle ride with the plain costings", () => {
    const body = (kind: "drive" | "walk" | "cycle") => valhalla.ask({ kind: "valhalla", url: "https://r.example" }, [PHAKDING, MONJO], kind).body as Record<string, unknown>;
    expect([body("drive").costing, body("walk").costing, body("cycle").costing]).toEqual(["auto", "pedestrian", "bicycle"]);
    expect(body("walk").costing_options).toBeUndefined();
    expect(valhalla.ask({ kind: "valhalla", url: "https://r.example" }, [PHAKDING, MONJO], "drive").headers).toBeUndefined();
  });

  const reply = {
    trip: {
      locations: [
        { type: "break", lat: 27.7402, lon: 86.7128, original_index: 0 },
        { type: "break", lat: 27.7711, lon: 86.7226, original_index: 1 },
        { type: "break", lat: 27.8069, lon: 86.714, original_index: 2 },
      ],
      legs: [
        { summary: { has_time_restrictions: false, time: 3541.2, length: 4.318, cost: 4012.5 }, shape: encodePolyline([PHAKDING, BEND, MONJO], 6) },
        { summary: { has_time_restrictions: false, time: 6102.8, length: 6.704, cost: 7230.1 }, shape: encodePolyline([MONJO, NAMCHE], 6) },
      ],
      summary: { time: 9644, length: 11.022, cost: 11242.6 },
      status_message: "Found route between points",
      status: 0,
      units: "kilometers",
      language: "en-US",
    },
  };

  it("reads one leg per pair of stops: the line, metres and seconds", () => {
    const legs = valhalla.read(reply, [PHAKDING, MONJO, NAMCHE], "hike");
    expect(legs).toHaveLength(2);
    expect(legs[0].line).toEqual([PHAKDING, BEND, MONJO]);
    expect(legs.map((l) => [Math.round(l.metres), l.seconds])).toEqual([
      [4318, 3541.2],
      [6704, 6102.8],
    ]);
  });

  it("refuses a reply that is not a route", () => {
    expect(reason(() => valhalla.read({}, [PHAKDING, MONJO], "hike"))).toBe("bad-reply");
    expect(reason(() => valhalla.read(reply, [PHAKDING, MONJO], "hike"))).toBe("bad-reply"); // two legs for one pair
    expect(reason(() => valhalla.read({ trip: { status: 0, legs: [{ summary: { time: 1, length: 1 } }] } }, [PHAKDING, MONJO], "hike"))).toBe("bad-reply");
  });

  it("tells 'no way between these places' from other errors", () => {
    expect(valhalla.whyNot(400, { error_code: 442, error: "No path could be found for input", status_code: 400, status: "Bad Request" })).toEqual({ reason: "no-route", detail: "442 No path could be found for input" });
    expect(valhalla.whyNot(400, { error_code: 171, error: "No suitable edges near location" }).reason).toBe("no-route");
    expect(valhalla.whyNot(400, { error_code: 154, error: "Path distance exceeds the max distance limit" }).reason).toBe("refused");
    expect(valhalla.whyNot(500, null).reason).toBe("bad-reply");
  });

  it("asks /height along the leg's own line and reads the heights, skipping gaps in the data", () => {
    const ask = valhalla.askHeight!(router, { line: [PHAKDING, BEND, MONJO], metres: 4318, seconds: 3541 });
    expect(ask.url).toBe("https://routes.example.com/height");
    expect(ask.body).toEqual({ encoded_polyline: encodePolyline([PHAKDING, BEND, MONJO], 6), shape_format: "polyline6", range: true, resample_distance: 72 });
    const heights = valhalla.readHeight!({
      encoded_polyline: "…",
      range_height: [
        [0, 2610],
        [72, 2618],
        [144, null],
        [216, 2640],
      ],
    });
    expect(heights).toEqual([
      { at: 0, height: 2610 },
      { at: 72, height: 2618 },
      { at: 216, height: 2640 },
    ]);
    expect(reason(() => valhalla.readHeight!({}))).toBe("bad-reply");
  });

  it("asks /sources_to_targets and reads times and distances, with null where there is no way", () => {
    const ask = valhalla.askMatrix!(router, [PHAKDING, MONJO], "drive");
    expect(ask.url).toBe("https://routes.example.com/sources_to_targets");
    expect(ask.body).toMatchObject({ sources: [{ lat: 27.7402, lon: 86.7128 }, { lat: 27.7711, lon: 86.7226 }], costing: "auto" });
    const m = valhalla.readMatrix!(
      {
        sources_to_targets: [
          [
            { distance: 0, time: 0, to_index: 0, from_index: 0 },
            { distance: 4.318, time: 600, to_index: 1, from_index: 0 },
          ],
          [
            { distance: null, time: null, to_index: 0, from_index: 1 },
            { distance: 0, time: 0, to_index: 1, from_index: 1 },
          ],
        ],
        units: "kilometers",
      },
      2,
    );
    expect(m.seconds).toEqual([
      [0, 600],
      [null, 0],
    ]);
    expect(m.metres).toEqual([
      [0, 4318],
      [null, 0],
    ]);
    expect(reason(() => valhalla.readMatrix!({ sources_to_targets: [[]] }, 2))).toBe("bad-reply");
  });

  it("asks /optimized_route and reads the visiting order", () => {
    expect(valhalla.askOrder!(router, [PHAKDING, MONJO, NAMCHE], "drive").url).toBe("https://routes.example.com/optimized_route");
    const o = valhalla.readOrder!({ trip: { status: 0, legs: [], locations: [{ original_index: 0 }, { original_index: 2 }, { original_index: 1 }, { original_index: 3 }], summary: { time: 5400, length: 61.5 } } }, 4);
    expect(o).toEqual({ order: [0, 2, 1, 3], metres: 61_500, seconds: 5400 });
    expect(reason(() => valhalla.readOrder!({ trip: { status: 0, legs: [], locations: [{ original_index: 0 }, { original_index: 0 }], summary: { time: 1, length: 1 } } }, 2))).toBe("bad-reply");
  });
});

describe("OpenRouteService", () => {
  const router: Router = { kind: "ors", url: "https://api.openrouteservice.org", key: "ors-key" };

  it("asks the hiking profile with heights, and sends the key the way the service wants it", () => {
    const ask = ors.ask(router, [PHAKDING, MONJO], "hike");
    expect(ask.url).toBe("https://api.openrouteservice.org/v2/directions/foot-hiking/geojson");
    expect(ask.headers).toEqual({ Authorization: "ors-key" });
    expect(ask.body).toEqual({
      coordinates: [
        [86.7128, 27.7402],
        [86.7226, 27.7711],
      ],
      elevation: true,
    });
    expect(ors.ask(router, [PHAKDING, MONJO], "walk").url).toContain("/foot-walking/");
    expect(ors.ask(router, [PHAKDING, MONJO], "drive").url).toContain("/driving-car/");
    expect((ors.ask(router, [PHAKDING, MONJO], "drive").body as Record<string, unknown>).elevation).toBeUndefined();
  });

  const reply = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        bbox: [86.7128, 27.7402, 2610, 86.7226, 27.8069, 3440],
        properties: {
          ascent: 890,
          descent: 60,
          segments: [
            { distance: 4318.2, duration: 3541.2, ascent: 260, descent: 40, steps: [] },
            { distance: 6704.1, duration: 6102.8, ascent: 630, descent: 20, steps: [] },
          ],
          way_points: [0, 2, 3],
          summary: { distance: 11022.3, duration: 9644 },
        },
        geometry: {
          type: "LineString",
          coordinates: [
            [86.7128, 27.7402, 2610],
            [86.7181, 27.756, 2700],
            [86.7226, 27.7711, 2830],
            [86.714, 27.8069, 3440],
          ],
        },
      },
    ],
    metadata: { service: "routing", query: { profile: "foot-hiking", format: "geojson" } },
  };

  it("reads each leg with its climb, descent and height profile", () => {
    const legs = ors.read(reply, [PHAKDING, MONJO, NAMCHE], "hike");
    expect(legs).toHaveLength(2);
    expect(legs[0].line).toEqual([PHAKDING, BEND, MONJO]);
    expect(legs[0]).toMatchObject({ metres: 4318.2, seconds: 3541.2, climb: 260, descent: 40 });
    expect(legs[0].profile!.map((p) => p.height)).toEqual([2610, 2700, 2830]);
    expect(legs[0].profile![0].at).toBe(0);
    expect(legs[0].profile![2].at).toBeGreaterThan(3400);
    expect(legs[1]).toMatchObject({ metres: 6704.1, climb: 630, descent: 20 });
    expect(legs[1].line).toEqual([MONJO, NAMCHE]);
  });

  it("reads a single drive from the summary when the reply has no segments, with no climb", () => {
    const drive = {
      features: [
        {
          properties: { summary: { distance: 15200, duration: 1500 }, way_points: [0, 1] },
          geometry: { coordinates: [[75.85, 26.98], [75.82, 26.92]] },
        },
      ],
    };
    const [leg] = ors.read(drive, [{ lat: 26.98, lng: 75.85 }, { lat: 26.92, lng: 75.82 }], "drive");
    expect(leg).toEqual({ line: [{ lat: 26.98, lng: 75.85 }, { lat: 26.92, lng: 75.82 }], metres: 15200, seconds: 1500 });
  });

  it("refuses a reply that does not split into the legs asked for", () => {
    expect(reason(() => ors.read({ features: [] }, [PHAKDING, MONJO], "hike"))).toBe("bad-reply");
    expect(reason(() => ors.read({ features: [{ properties: { summary: { distance: 1, duration: 1 } }, geometry: { coordinates: [[1, 2], [3, 4]] } }] }, [PHAKDING, MONJO, NAMCHE], "hike"))).toBe("bad-reply");
  });

  it("tells 'no way' from 'over the plan's limits'", () => {
    expect(ors.whyNot(404, { error: { code: 2010, message: "Could not find routable point within a radius of 350.0 meters of specified coordinate 0: 86.7128 27.7402." } }).reason).toBe("no-route");
    expect(ors.whyNot(404, { error: { code: 2009, message: "Route could not be found" } }).reason).toBe("no-route");
    expect(ors.whyNot(400, { error: { code: 2004, message: "The approximated route distance must not be greater than 6000000.0 meters." } }).reason).toBe("refused");
    expect(ors.whyNot(500, { error: "Internal error" })).toEqual({ reason: "bad-reply", detail: "Internal error" });
  });

  it("asks the matrix and reads seconds and metres", () => {
    const ask = ors.askMatrix!(router, [PHAKDING, MONJO], "drive");
    expect(ask.url).toBe("https://api.openrouteservice.org/v2/matrix/driving-car");
    expect(ask.body).toEqual({ locations: [[86.7128, 27.7402], [86.7226, 27.7711]], metrics: ["duration", "distance"] });
    expect(ors.readMatrix!({ durations: [[0, 610.2], [null, 0]], distances: [[0, 4318], [null, 0]] }, 2)).toEqual({ seconds: [[0, 610.2], [null, 0]], metres: [[0, 4318], [null, 0]] });
    expect(reason(() => ors.readMatrix!({ durations: [[0]] }, 2))).toBe("bad-reply");
  });
});

describe("OSRM", () => {
  const router: Router = { kind: "osrm", url: "https://router.project-osrm.org" };
  const A = { lat: 21.145, lng: 79.0867 };
  const B = { lat: 20.425, lng: 79.097 };
  const C = { lat: 19.8326, lng: 79.4686 };
  const mid = { lat: 20.76, lng: 79.05 };
  const mid2 = { lat: 20.16, lng: 79.3 };

  it("is car only, and asks exactly what Orbit asked before", () => {
    expect(osrm.kinds).toEqual(["drive"]);
    expect(osrm.ask(router, [A, B], "drive")).toEqual({ url: "https://router.project-osrm.org/route/v1/driving/79.086700,21.145000;79.097000,20.425000?overview=full&geometries=polyline&steps=false", headers: undefined });
  });

  it("cuts the drive into legs at the snapped stops, with exact metres and seconds", () => {
    const reply = {
      code: "Ok",
      routes: [{ geometry: encodePolyline([A, mid, B, mid2, C]), legs: [{ distance: 91234.5, duration: 6300.4 }, { distance: 80120, duration: 7200 }], distance: 171354.5, duration: 13500.4 }],
      waypoints: [{ location: [79.0867, 21.145] }, { location: [79.097, 20.425] }, { location: [79.4686, 19.8326] }],
    };
    const legs = osrm.read(reply, [A, B, C], "drive");
    expect(legs.map((l) => [l.line.length, l.metres, l.seconds])).toEqual([
      [3, 91234.5, 6300.4],
      [3, 80120, 7200],
    ]);
    expect(legs[1].line[0]).toEqual(B);
  });

  it("refuses 'no route' and anything that is not a route", () => {
    expect(reason(() => osrm.read({ code: "NoRoute", message: "Impossible route between points" }, [A, B], "drive"))).toBe("no-route");
    expect(reason(() => osrm.read({ code: "Ok", routes: [] }, [A, B], "drive"))).toBe("bad-reply");
    expect(osrm.whyNot(400, { code: "NoSegment", message: "Could not find a matching segment for coordinate 0" }).reason).toBe("no-route");
    expect(osrm.whyNot(400, { code: "InvalidQuery" }).reason).toBe("bad-reply");
  });

  it("asks the table for a matrix", () => {
    expect(osrm.askMatrix!(router, [A, B], "drive").url).toBe("https://router.project-osrm.org/table/v1/driving/79.086700,21.145000;79.097000,20.425000?annotations=duration,distance");
    expect(osrm.readMatrix!({ code: "Ok", durations: [[0, 6300], [6400, 0]], distances: [[0, 91234], [91500, 0]] }, 2).seconds).toEqual([[0, 6300], [6400, 0]]);
    expect(reason(() => osrm.readMatrix!({ code: "InvalidQuery" }, 2))).toBe("bad-reply");
  });

  it("cutLine walks forward, so a road that passes a stop twice is cut at the first pass after the last cut", () => {
    const line = [0, 1, 2, 1, 0].map((lat) => ({ lat, lng: 0 }));
    expect(cutLine(line, [{ lat: 2, lng: 0 }, { lat: 1, lng: 0 }]).map((p) => p.map((q) => q.lat))).toEqual([[0, 1, 2], [2, 1], [1, 0]]);
  });
});

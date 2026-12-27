import { describe, expect, it } from "vitest";
import { encodePolyline, roadKey } from "../roads";
import type { Day, LatLng, Stop } from "../types";
import { MB, SIZE_GOAL, boxAround, corridor, covers, estimateBytes, locatedStops, mapRequest, planZoom, tidy, tileCount, tripBoxes } from "./area";
import type { Box } from "./types";

const stop = (id: string, time: string, coords: LatLng | null, place = id, extra: Partial<Stop> = {}): Stop => ({ id, time, place, note: "", coords, ...extra });
const day = (...stops: Stop[]): Day => ({ title: "", stops });
const widthKm = (b: Box) => (b[2] - b[0]) * 111.32 * Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180);
const heightKm = (b: Box) => (b[3] - b[1]) * 111.32;

const LUKLA = { lat: 27.6869, lng: 86.7314 };
const PHAKDING = { lat: 27.74, lng: 86.7128 };
const NAMCHE = { lat: 27.8069, lng: 86.714 };
const KTM = { lat: 27.7172, lng: 85.324 };
const PUNE = { lat: 18.5204, lng: 73.8567 };
const MUMBAI = { lat: 19.076, lng: 72.8777 };

describe("the area a trip's map must cover", () => {
  it("is empty when nothing has a map location", () => {
    expect(tripBoxes({ days: [day(stop("a", "09:00", null))] })).toEqual([]);
    expect(mapRequest({ days: [] })).toBeNull();
  });

  it("gives one stop a box about 10 km across, rounded outwards", () => {
    const [b] = tripBoxes({ days: [day(stop("a", "09:00", PUNE))] });
    expect(widthKm(b)).toBeGreaterThanOrEqual(10);
    expect(widthKm(b)).toBeLessThan(13);
    expect(heightKm(b)).toBeGreaterThanOrEqual(10);
    expect(covers([b], [PUNE])).toBe(true);
    expect(b.every((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-9)).toBe(true);
  });

  it("asks for the same boxes when a pin moves a few metres", () => {
    const a = tripBoxes({ days: [day(stop("a", "09:00", PUNE))] });
    const b = tripBoxes({ days: [day(stop("a", "09:00", { lat: PUNE.lat + 0.0001, lng: PUNE.lng + 0.0001 }))] });
    expect(b).toEqual(a);
  });

  it("covers the whole corridor of a trek leg, not just its two ends", () => {
    const trek = { days: [day(stop("a", "08:00", LUKLA, "Lukla"), stop("b", "12:00", NAMCHE, "Trek to Namche Bazaar"))] };
    const boxes = tripBoxes(trek);
    // Halfway up the valley, 7 km from either end, and 1.5 km off the straight line
    const midway = { lat: (LUKLA.lat + NAMCHE.lat) / 2, lng: (LUKLA.lng + NAMCHE.lng) / 2 + 0.015 };
    expect(covers(boxes, [LUKLA, NAMCHE, PHAKDING, midway])).toBe(true);
  });

  it("keeps only the two ends of a flight", () => {
    const boxes = tripBoxes({ days: [day(stop("a", "06:00", KTM, "Kathmandu"), stop("b", "07:00", LUKLA, "Fly to Lukla"))] });
    expect(boxes).toHaveLength(2);
    expect(covers(boxes, [{ lat: 27.7, lng: 86.0 }])).toBe(false);
  });

  it("follows a drive's saved road, and adds nothing for a drive with no saved road", () => {
    const bend = { lat: 18.75, lng: 73.4 }; // Lonavala way: off the straight line
    const a = stop("a", "08:00", MUMBAI);
    const b = stop("b", "11:00", PUNE);
    const bare = tripBoxes({ days: [day(a, b)] });
    expect(covers(bare, [bend])).toBe(false);
    const withRoad = { ...a, road: { key: roadKey(a, b), km: 150, minutes: 180, line: encodePolyline([MUMBAI, bend, PUNE]) } };
    const boxes = tripBoxes({ days: [day(withRoad, b)] });
    expect(covers(boxes, [MUMBAI, bend, PUNE])).toBe(true);
    // A narrow strip, not the whole rectangle between the cities
    const strip = boxes.reduce((n, x) => n + widthKm(x) * heightKm(x), 0);
    expect(strip).toBeLessThan(0.5 * 130 * 80);
  });

  it("joins legs across days and includes the towns of a multi-place trip", () => {
    const boxes = tripBoxes({
      days: [day(stop("a", "09:00", LUKLA, "Lukla")), day(stop("b", "09:00", PHAKDING, "Trek to Phakding"))],
      destinations: [{ coords: KTM }],
    });
    expect(covers(boxes, [KTM, LUKLA, PHAKDING, { lat: (LUKLA.lat + PHAKDING.lat) / 2, lng: (LUKLA.lng + PHAKDING.lng) / 2 }])).toBe(true);
    expect(locatedStops([day(stop("z", "10:00", PUNE), stop("y", "08:00", MUMBAI), stop("x", "09:00", null))]).map((s) => s.id)).toEqual(["y", "z"]);
  });

  it("tidy drops boxes inside others and joins neighbours to stay under the server's limit", () => {
    const big: Box = [73, 18, 74, 19];
    expect(tidy([big, [73.2, 18.2, 73.4, 18.4]])).toEqual([big]);
    const chain = Array.from({ length: 40 }, (_, i) => boxAround({ lat: 20 + i * 0.2, lng: 75 }, 3));
    const few = tidy(chain, 10);
    expect(few).toHaveLength(10);
    expect(covers(few, chain.map((b) => ({ lat: (b[1] + b[3]) / 2, lng: (b[0] + b[2]) / 2 })))).toBe(true);
  });

  it("cuts a corridor into boxes along the line", () => {
    const line = Array.from({ length: 31 }, (_, i) => ({ lat: 27 + i * 0.01, lng: 86 + i * 0.01 }));
    const boxes = corridor(line, 1);
    expect(boxes.length).toBeGreaterThan(3);
    expect(covers(boxes, line)).toBe(true);
    expect(Math.max(...boxes.map(widthKm))).toBeLessThan(12);
  });
});

describe("tiles, size and zoom", () => {
  const city = [boxAround(PUNE, 20)]; // a 40 km box
  const safari = [boxAround({ lat: -2.8, lng: 35.4 }, 150)]; // 300 km across

  it("counts a tile once when two boxes share it, and four times as many one zoom deeper", () => {
    const one = tileCount(city, 12);
    expect(tileCount([...city, ...city], 12)).toBe(one);
    expect(tileCount(city, 0)).toBe(1);
    const z14 = tileCount(city, 14);
    expect(z14).toBeGreaterThan(250);
    expect(z14).toBeLessThan(450);
    expect(tileCount(city, 13)).toBeLessThan(z14);
  });

  it("stays quick and close for a huge area by counting a few zooms up", () => {
    const n = tileCount(safari, 14);
    // 300 x 300 km at 2.44 km a tile near the equator: about 15,000 tiles
    expect(n).toBeGreaterThan(12_000);
    expect(n).toBeLessThan(22_000);
  });

  it("estimates more for a deeper zoom and for more ground", () => {
    expect(estimateBytes(city, 14)).toBeGreaterThan(estimateBytes(city, 13));
    expect(estimateBytes(safari, 12)).toBeGreaterThan(estimateBytes(city, 12));
  });

  it("caps the zoom so a big trip stays under 40 MB", () => {
    const plan = planZoom(safari);
    expect(plan.maxZoom).toBeLessThan(14);
    expect(plan.bytes).toBeLessThanOrEqual(SIZE_GOAL.max);
    expect(plan.tooBig).toBe(false);
    expect(estimateBytes(safari, plan.maxZoom + 1)).toBeGreaterThan(SIZE_GOAL.max);
  });

  it("gives a small area one zoom more while it still fits, and never goes past the limits", () => {
    const village = [boxAround(NAMCHE, 5)];
    expect(planZoom(village).maxZoom).toBe(15);
    const continent = [[60, 5, 100, 40] as Box];
    const plan = planZoom(continent);
    expect(plan).toMatchObject({ maxZoom: 10, tooBig: true });
    expect(planZoom(city, { min: 1 * MB, max: 40 * MB }).maxZoom).toBe(14);
  });

  it("puts boxes, zoom and estimate together for the pack server", () => {
    const req = mapRequest({ days: [day(stop("a", "08:00", LUKLA, "Lukla"), stop("b", "12:00", NAMCHE, "Trek to Namche Bazaar"))] })!;
    expect(req.boxes.length).toBeGreaterThan(1);
    expect(req.maxZoom).toBeGreaterThanOrEqual(14);
    expect(req.estimate).toBeGreaterThan(1 * MB);
    expect(req.estimate).toBeLessThanOrEqual(SIZE_GOAL.max);
  });
});

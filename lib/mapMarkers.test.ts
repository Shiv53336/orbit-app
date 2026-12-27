import { describe, expect, it } from "vitest";
import { buildMarkers, pickLabels, pickPhotoMarkers, scaleBar, type MapDay } from "./mapMarkers";

const at = (lat: number, lng: number) => ({ lat, lng });
const day = (n: number, points: [string, number, number][]): MapDay => ({ day: n, color: `#00000${n}`, points: points.map(([id, lat, lng]) => ({ id, name: `Stop ${id}`, coords: at(lat, lng) })) });

const DAYS = [
  day(1, [["a", 17.0, 78.0], ["b", 17.2, 78.2], ["c", 17.5, 78.5]]),
  day(2, [["d", 17.5, 78.5], ["e", 17.8, 78.8], ["f", 18.0, 79.0]]),
  day(3, [["g", 18.0, 79.0], ["h", 18.3, 79.3], ["i", 18.0, 79.0]]),
];

describe("the whole trip on the map", () => {
  it("one numbered pin per night stay, dots for the stops between", () => {
    const { pins, dots, stops } = buildMarkers(DAYS);
    expect(pins.map((p) => [p.num, p.id, p.days])).toEqual([[1, "c", [1]], [2, "f", [2, 3]]]);
    expect(dots.map((d) => d.id)).toEqual(["a", "b", "e", "h"]);
    expect(stops).toEqual([]);
  });
});

describe("one picked day on the map", () => {
  it("numbers and names every stop of that day in visit order", () => {
    const { stops } = buildMarkers(DAYS, 2);
    expect(stops.map((s) => [s.label, s.name, s.ids])).toEqual([["1", "Stop d", ["d"]], ["2", "Stop e", ["e"]], ["3", "Stop f", ["f"]]]);
    expect(stops.every((s) => s.day === 2 && s.color === "#000002")).toBe(true);
  });

  it("was only the night stay before: the stops between now have a number too", () => {
    const { stops } = buildMarkers(DAYS, 1);
    expect(stops).toHaveLength(3);
    expect(stops[0]).toMatchObject({ label: "1", name: "Stop a" });
    expect(stops[1]).toMatchObject({ label: "2", name: "Stop b" });
  });

  it("a place visited twice in the day is one marker with both numbers", () => {
    const { stops } = buildMarkers(DAYS, 3);
    expect(stops.map((s) => [s.label, s.ids])).toEqual([["1·3", ["g", "i"]], ["2", ["h"]]]);
  });

  it("keeps the other days' markers, but none under a numbered stop", () => {
    const { pins, dots } = buildMarkers(DAYS, 2);
    // Day 1's night stay is where Day 2 starts, and Day 2's own night stay is stop 3: both give way
    expect(pins).toEqual([]);
    expect(dots.map((d) => d.id)).toEqual(["a", "b", "h"]);
  });

  it("a day with no pinned stops shows the trip as it was", () => {
    const days = [...DAYS, day(4, [])];
    expect(buildMarkers(days, 4).stops).toEqual([]);
    expect(buildMarkers(days, 4).pins).toHaveLength(2);
  });
});

describe("name labels that would cover each other", () => {
  const box = (x: number, y: number, w = 60, h = 18) => ({ x, y, w, h });

  it("all show when there is room", () => {
    expect(pickLabels([box(0, 0), box(100, 0), box(200, 0)])).toEqual([true, true, true]);
  });

  it("the first and the last stop win; one between them that overlaps is hidden", () => {
    expect(pickLabels([box(0, 0), box(30, 5), box(50, 0)])).toEqual([true, false, false]);
    expect(pickLabels([box(0, 0), box(30, 5), box(70, 0)])).toEqual([true, false, true]);
  });

  it("a label never covers another stop's marker", () => {
    const markers = [box(20, -30, 28, 28), box(40, 2, 28, 28)];
    expect(pickLabels([box(0, 0), box(200, 0)], markers)).toEqual([false, true]);
  });

  it("photo markers too close together fall back to the plain marker", () => {
    expect(pickPhotoMarkers([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 100, y: 0 }])).toEqual([true, false, true]);
  });
});

describe("the distance scale of the route sketch", () => {
  it("picks a round length that fits", () => {
    expect(scaleBar(1, 90, "km")).toEqual({ px: 50, label: "50 km" });
    expect(scaleBar(0.25, 90, "km")).toEqual({ px: 80, label: "20 km" });
    expect(scaleBar(30, 100, "km")).toEqual({ px: 2000 / 30, label: "2,000 km" });
  });

  it("goes down to metres for a walk around town", () => {
    // 90 px is 450 m here: the longest round length that fits is 200 m
    expect(scaleBar(0.005, 90, "km")).toEqual({ px: 40, label: "200 m" });
  });

  it("speaks miles and feet on a device set to miles", () => {
    const s = scaleBar(1, 90, "mi")!;
    expect(s.label).toBe("50 mi");
    expect(s.px).toBeCloseTo(80.47, 1);
    expect(scaleBar(0.001, 90, "mi")!.label).toBe("200 ft");
  });

  it("draws nothing without a size", () => {
    expect(scaleBar(0, 90, "km")).toBeNull();
    expect(scaleBar(1, 0, "km")).toBeNull();
  });
});

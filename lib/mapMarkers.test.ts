import { describe, expect, it } from "vitest";
import { buildMarkers, groupMarks, middleOf, numberBox, numbersLabel, placeNames, scaleBar, unwrapDays, type MapDay } from "./mapMarkers";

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

describe("what stands on the map says enough", () => {
  it("three nights in one hotel are one pin with all its days, named after the hotel", () => {
    const hotel = { id: "h", name: "Hotel Raj", coords: at(17.5, 78.5) };
    const { pins } = buildMarkers([...DAYS.slice(0, 1).map((d) => ({ ...d, night: hotel })), { ...DAYS[1], night: { ...hotel, id: "h2" } }, { ...DAYS[2], night: { ...hotel, id: "h3" } }]);
    expect(pins.map((p) => [p.label, p.name])).toEqual([["1–3", "Hotel Raj"]]);
  });

  it("no stop is left out for being close to another", () => {
    const venice = [1, 2, 3].map((n) => day(n, Array.from({ length: 8 }, (_, i): [string, number, number] => [`${n}-${i}`, 45.43 + n * 0.001, 12.33 + i * 0.001])));
    const { pins, dots } = buildMarkers(venice);
    expect(pins.length + dots.length).toBe(24);
  });

  it("writes the numbers of a mark in few letters", () => {
    expect([[3], [1, 5], [3, 4, 5, 6], [1, 3, 4, 5], [2, 2], [1, 4, 8]].map(numbersLabel)).toEqual(["3", "1·5", "3–6", "1·3–5", "2", "1…8"]);
  });

  it("a trip over the Pacific stays on one side of the world", () => {
    const [d] = unwrapDays([{ ...day(1, [["a", -36.85, 174.76], ["b", 21.3, -157.86]]), legs: [{ line: [at(-36.85, 174.76), at(21.3, -157.86)], dashed: true }] }]);
    expect(d.points[1].coords.lng).toBeCloseTo(202.14);
    expect(d.legs![0].line[1].lng).toBeCloseTo(202.14);
  });
});

describe("marks and names on the screen", () => {
  it("marks that would lie on each other become one, the first one", () => {
    expect(groupMarks([{ x: 100, y: 100, r: 26 }, { x: 110, y: 104, r: 26 }, { x: 300, y: 100, r: 26 }])).toEqual([0, 0, 2]);
    expect(groupMarks([{ x: 0, y: 0, r: 26 }, { x: 46, y: 0, r: 26 }])).toEqual([0, 1]);
  });

  const map = { w: 360, h: 430 };
  const mark = (x: number, y: number, w = 90) => ({ x, y, r: 26, w, h: 20 });
  const hits = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  it("a name stands under its mark, and finds another side when something is there", () => {
    const [under] = placeNames([mark(180, 200)], map);
    expect(under).toEqual({ x: 135, y: 230, w: 90, h: 20 });
    const [over] = placeNames([mark(180, 200)], map, [{ x: 100, y: 225, w: 160, h: 60 }]);
    expect(over!.y).toBeLessThan(180);
  });

  it("no name covers a name, a mark or a button, or leaves the map", () => {
    const marks = [mark(30, 60), mark(80, 100), mark(140, 130), mark(330, 390), mark(345, 200, 120)];
    const button = { x: 300, y: 10, w: 48, h: 180 };
    const names = placeNames(marks, map, [button]);
    expect(names.filter(Boolean).length).toBeGreaterThanOrEqual(3);
    names.forEach((n, i) => {
      if (!n) return;
      expect(n.x >= 0 && n.y >= 0 && n.x + n.w <= map.w && n.y + n.h <= map.h).toBe(true);
      expect(hits(n, button)).toBe(false);
      names.forEach((o, j) => o && j !== i && expect(hits(n, o)).toBe(false));
      marks.forEach((m, j) => j !== i && expect(hits(n, { x: m.x - m.r, y: m.y - m.r, w: 52, h: 52 })).toBe(false));
    });
  });

  it("with large text a name keeps clear of the numbers, its own and others', and changes nowhere else", () => {
    // As it was measured at 1.3 times: "2–4" on the chosen stop is 47 by 30
    const stop = { ...mark(59, 200, 62), r: 32, num: numberBox({ x: 59, y: 200, r: 26 }, 47, 30, 1.3, 1.14) };
    expect([stop.num.x + stop.num.w, stop.num.y + stop.num.h].map(Math.round)).toEqual([99, 190]);
    // The card lies under it: over the stop is its number
    const card = { x: 0, y: 225, w: 360, h: 100 };
    const [before] = placeNames([{ ...stop, num: undefined }], map, [card]);
    expect(hits(before!, stop.num)).toBe(true);
    const [beside] = placeNames([stop], map, [card]);
    expect(beside).not.toBeNull();
    expect(hits(beside!, stop.num)).toBe(false);
    // Nothing beside it either: over its number
    const [above] = placeNames([stop], map, [card, { x: 100, y: 150, w: 260, h: 75 }]);
    expect(above!.y + above!.h).toBeLessThan(stop.num.y);
    // Another stop's number is no place for it, and with room under the stop it stands where it always did
    const other = { ...mark(75, 262), num: numberBox({ x: 75, y: 262, r: 26 }, 40, 44, 2) };
    placeNames([stop, other], map).forEach((n) => n && expect(hits(n, stop.num) || hits(n, other.num)).toBe(false));
    expect(placeNames([stop], map)).toEqual(placeNames([{ ...stop, num: undefined }], map));
  });

  it("the km of a leg stand half way along it", () => {
    expect(middleOf([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])).toEqual({ x: 100, y: 0, length: 200 });
    expect(middleOf([{ x: 0, y: 0 }])).toBeNull();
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

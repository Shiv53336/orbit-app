import { describe, expect, it } from "vitest";
import { besideTools, between, fit, fitInsets, isClear, kmPerPx, numberRoom, pan, project, toolsInPairs, unproject, zoomAt } from "./mapCamera";

const size = { w: 360, h: 430 };
const none = { top: 0, right: 0, bottom: 0, left: 0 };
const PARIS = { lat: 48.8566, lng: 2.3522 };
const cam = { center: PARIS, zoom: 12 };

describe("the map's camera", () => {
  it("puts the centre in the middle and finds a spot again", () => {
    expect(project(PARIS, cam, size)).toEqual({ x: 180, y: 215 });
    const back = unproject({ x: 20, y: 400 }, cam, size);
    const p = project(back, cam, size);
    expect(p.x).toBeCloseTo(20, 4);
    expect(p.y).toBeCloseTo(400, 4);
  });

  it("agrees with the ground: a degree of latitude is about 111 km", () => {
    const at = { center: { lat: 0, lng: 0 }, zoom: 8 };
    const p = project({ lat: 1, lng: 0 }, at, size);
    expect((215 - p.y) * kmPerPx(at)).toBeCloseTo(111.3, 0);
  });

  it("fits every point inside the free part of the map", () => {
    const points = [{ lat: 21.12, lng: 79.07 }, { lat: 8.08, lng: 77.55 }, { lat: 17.44, lng: 79.95 }];
    const insets = { top: 60, right: 72, bottom: 140, left: 40 };
    const c = fit(points, size, insets, 16)!;
    for (const p of points.map((x) => project(x, c, size))) {
      expect(p.x).toBeGreaterThanOrEqual(39.9);
      expect(p.x).toBeLessThanOrEqual(288.1);
      expect(p.y).toBeGreaterThanOrEqual(59.9);
      expect(p.y).toBeLessThanOrEqual(290.1);
    }
    // One stop, or stops on one spot: as near as allowed, not to the end of the zoom
    expect(fit([PARIS], size, none, 15)).toMatchObject({ zoom: 15 });
    expect(fit([], size, none, 15)).toBeNull();
  });

  it("still fits when the card and the buttons ask for more than the map has", () => {
    const c = fit([PARIS, { lat: 48.9, lng: 2.4 }], { w: 320, h: 200 }, { top: 64, right: 72, bottom: 260, left: 48 }, 16)!;
    expect(Number.isFinite(c.zoom)).toBe(true);
    const p = project(PARIS, c, { w: 320, h: 200 });
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(200);
  });

  it("zooms about the finger, pans with it, and glides between two views", () => {
    const at = { x: 90, y: 100 };
    const under = unproject(at, cam, size);
    const closer = zoomAt(cam, 2, at, size);
    expect(project(under, closer, size).x).toBeCloseTo(90, 3);
    expect(project(PARIS, pan(cam, 30, -10), size)).toMatchObject({ x: expect.closeTo(210, 3), y: expect.closeTo(205, 3) });
    expect(between(cam, closer, 1).center.lat).toBeCloseTo(closer.center.lat, 6);
    expect(between(cam, closer, 0)).toMatchObject({ zoom: 12 });
  });

  it("opens with every stop clear of the map's buttons, its number too", () => {
    // map.css: a picture 52 wide whose number stands out by 7 at the right and, 20 high and its edge, 7 at the top; all of
    // it larger while the stop is chosen. The number grows with the phone's text, the picture doesn't.
    for (const tz of [1, 1.3, 2, 3]) {
      const half = (26 + 7 * tz) * 1.14;
      expect(besideTools(false, tz) - half).toBeGreaterThan(58);
      expect(besideTools(true, tz) - half).toBeGreaterThan(106);
      expect(40 + numberRoom(tz).up).toBeGreaterThan((26 + 20 * tz + 4 - 17) * 1.14);
    }
    // A small phone's map still has room for the route beside them
    expect(fitInsets({ top: 40, right: besideTools(true), bottom: 100, left: 34 }, { w: 288, h: 300 }).right).toBe(besideTools(true));
  });

  it("stands the buttons two by two when a column would go on under the card", () => {
    // 360 x 740: the approved column. 320 x 600 and 360 x 640: the map is 300 and 334 high, the card takes about 147
    expect(toolsInPairs(4, 430 - 147)).toBe(false);
    expect(toolsInPairs(4, 300 - 147)).toBe(true);
    expect(toolsInPairs(4, 334 - 147)).toBe(true);
    // No card on it: room for the column. Two buttons alone always have it, and nothing is measured yet
    expect(toolsInPairs(4, 300)).toBe(false);
    expect(toolsInPairs(2, 100)).toBe(false);
    expect(toolsInPairs(4, 0)).toBe(false);
  });

  it("knows a spot under a button", () => {
    expect(isClear({ x: 330, y: 100 }, size, none, [{ x: 302, y: 10, w: 48, h: 200 }])).toBe(false);
    expect(isClear({ x: 180, y: 100 }, size, none, [{ x: 302, y: 10, w: 48, h: 200 }])).toBe(true);
  });
});

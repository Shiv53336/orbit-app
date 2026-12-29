import { describe, expect, it } from "vitest";
import { heldIn, NO_ZOOM, ZOOM_MAX, zoomAt } from "./photoZoom";

const box = { w: 400, h: 600 };
const photo = { w: 400, h: 300 };

describe("zooming into a photo", () => {
  it("keeps the point under the finger where it is", () => {
    const at = { x: 60, y: 20 };
    const z = zoomAt(NO_ZOOM, 3, at, box, photo);
    expect((at.x - z.x) / z.s).toBeCloseTo(60);
    expect((at.y - z.y) / z.s).toBeCloseTo(20);
  });

  it("never lets an edge come inside the box", () => {
    expect(heldIn({ s: 2, x: 999, y: -999 }, box, photo)).toEqual({ s: 2, x: 200, y: 0 });
    expect(heldIn({ s: 3, x: -999, y: 999 }, box, photo)).toEqual({ s: 3, x: -400, y: 150 });
  });

  it("goes back to the middle at its own size, and no further than the limit", () => {
    expect(zoomAt({ s: 2, x: 120, y: 0 }, 0.4, { x: 0, y: 0 }, box, photo)).toEqual(NO_ZOOM);
    expect(zoomAt(NO_ZOOM, 40, { x: 0, y: 0 }, box, photo).s).toBe(ZOOM_MAX);
  });
});

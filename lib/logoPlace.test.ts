import { describe, expect, it } from "vitest";
import { edgeColour, fillAt, placeLogo, startPlace } from "./logoPlace";

const mid = { x: 0.5, y: 0.5 };

describe("placeLogo", () => {
  it("shows a long logo whole at first, with nothing cut off", () => {
    const at = placeLogo(900, 300, startPlace(900, 300), 128);
    expect(at.w).toBeCloseTo(128);
    expect(at.h).toBeCloseTo(128 / 3);
    expect(at.x).toBeCloseTo(0);
    expect(at.y).toBeCloseTo((128 - 128 / 3) / 2);
    expect(at).toMatchObject({ wide: false, high: false });
  });

  it("fills the tile with one that is square, or nearly", () => {
    for (const [w, h] of [[500, 500], [500, 450]]) {
      const at = placeLogo(w, h, startPlace(w, h), 128);
      expect(Math.min(at.w, at.h)).toBeCloseTo(128);
    }
  });

  it("fills the tile exactly at fillAt, and can be moved to either end", () => {
    const size = fillAt(900, 300);
    const left = placeLogo(900, 300, { size, x: 0, y: 0.5 }, 128);
    expect(left.h).toBeCloseTo(128);
    expect(left.x).toBeCloseTo(0);
    expect(left).toMatchObject({ wide: true, high: false });
    const right = placeLogo(900, 300, { size, x: 1, y: 0.5 }, 128);
    expect(right.x + right.w).toBeCloseTo(128);
  });

  it("goes twice as close as filled, and no closer", () => {
    expect(placeLogo(400, 400, { size: 1, ...mid }, 128).w).toBeCloseTo(256);
    expect(placeLogo(400, 400, { size: 9, ...mid }, 128).w).toBeCloseTo(256);
  });
});

describe("edgeColour", () => {
  const four = (...c: number[][]) => c.flat();
  const green = [10, 120, 60, 255];
  it("is the logo's own colour when all four corners have it", () => {
    expect(edgeColour(four(green, green, [12, 121, 60, 255], green))).toBe("rgb(11, 120, 60)");
  });
  it("is white when they differ, or can be seen through", () => {
    expect(edgeColour(four(green, green, [250, 250, 250, 255], green))).toBe("rgb(255, 255, 255)");
    expect(edgeColour(four(green, green, green, [10, 120, 60, 0]))).toBe("rgb(255, 255, 255)");
    expect(edgeColour([])).toBe("rgb(255, 255, 255)");
  });
});

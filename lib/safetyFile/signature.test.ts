import { describe, expect, it } from "vitest";
import { SIG_H, SIG_MAX, SIG_W, inkLength, isSignaturePath, parseSignature, pathToStrokes, signatureOk, strokesToPath } from "./signature";

describe("a signature drawn with a finger", () => {
  it("is kept as lines inside one box, whatever the size of the pad", () => {
    const path = strokesToPath([[{ x: 0, y: 0 }, { x: 150, y: 50 }, { x: 300, y: 100 }]], { w: 300, h: 100 });
    expect(path).toBe(`M0 0 L300 100 L${SIG_W} ${SIG_H}`);
    expect(isSignaturePath(path)).toBe(true);
  });

  it("drops a finger held still, stays inside the box and keeps separate strokes separate", () => {
    const path = strokesToPath(
      [
        [{ x: 10, y: 10 }, { x: 10, y: 10 }, { x: 10.2, y: 10 }, { x: -50, y: 999 }],
        [{ x: 100, y: 20 }, { x: NaN, y: 1 }, { x: 120, y: 30 }],
      ],
      { w: 600, h: 200 },
    );
    expect(path).toBe("M10 10 L0 200 M100 20 L120 30");
  });

  it("keeps a single tap as a dot, and a long scrawl within the size limit", () => {
    expect(strokesToPath([[{ x: 5, y: 5 }]], { w: 600, h: 200 })).toBe("M5 5 L5 5");
    const scrawl = Array.from({ length: 6000 }, (_, i) => ({ x: (i * 7) % 600, y: (i * 13) % 200 }));
    const path = strokesToPath([scrawl], { w: 600, h: 200 });
    expect(isSignaturePath(path)).toBe(true);
    expect(path.length).toBeLessThan(SIG_MAX);
  });

  it("can be gone on with: the strokes come back out of the kept drawing, and a new one is added to them", () => {
    const box = { w: SIG_W, h: SIG_H };
    const kept = "M10 10 L0 200 M100 20 L120 30 M5 5 L5 5";
    expect(strokesToPath(pathToStrokes(kept), box)).toBe(kept);
    expect(strokesToPath([...pathToStrokes(kept), [{ x: 300, y: 50 }, { x: 340, y: 90 }]], box)).toBe(`${kept} M300 50 L340 90`);
    expect(pathToStrokes("")).toEqual([]);
    expect(pathToStrokes("L1 1 <script>")).toEqual([]);
  });

  it("is nothing without a pad", () => {
    expect(strokesToPath([[{ x: 1, y: 1 }]], { w: 0, h: 0 })).toBe("");
  });

  it("only lets moves and lines with whole numbers into a page", () => {
    for (const bad of ['M0 0 L10 10"/><script>alert(1)</script>', "M0 0 C1 1 2 2 3 3", "M0 0 L1.5 2", "L0 0", "", "M0 0 L10 10 ", 42, null, `M0 0${" L1 1".repeat(3000)}`]) expect(isSignaturePath(bad)).toBe(false);
  });

  it("counts as a signature only with enough ink, or a typed name", () => {
    expect(inkLength("M0 0 L30 40 M100 100 L100 150")).toBe(100);
    expect(signatureOk({ kind: "drawn", path: "M5 5 L5 5" })).toBe(false);
    expect(signatureOk({ kind: "drawn", path: "M0 0 L300 100 L600 200" })).toBe(true);
    expect(signatureOk({ kind: "typed", name: "James Whitfield" })).toBe(true);
    expect(signatureOk({ kind: "typed", name: " J " })).toBe(false);
    expect(signatureOk(null)).toBe(false);
  });

  it("reads a stored signature and refuses anything else", () => {
    expect(parseSignature({ kind: "drawn", path: "M0 0 L9 9" })).toEqual({ kind: "drawn", path: "M0 0 L9 9" });
    expect(parseSignature({ kind: "drawn", path: "<svg onload=x>" })).toBeNull();
    expect(parseSignature({ kind: "typed", name: "  Asha Rao " })).toEqual({ kind: "typed", name: "Asha Rao" });
    expect(parseSignature({ kind: "photo", url: "x" })).toBeNull();
  });
});

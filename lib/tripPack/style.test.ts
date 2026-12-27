import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { packStyle, PACK_SOURCE } from "./style";

describe("the saved map's style", () => {
  for (const dark of [false, true]) {
    it(`is a valid MapLibre style (${dark ? "dark" : "light"})`, () => {
      const errors = validateStyleMin(packStyle({ url: "pmtiles://orbit-pack-t1", dark, maxZoom: 13 }) as never);
      expect(errors.map((e) => e.message)).toEqual([]);
    });
  }

  it("asks the network for nothing: no fonts, no icons, one source that reads the pack", () => {
    const style = packStyle({ url: "pmtiles://orbit-pack-t1", maxZoom: 13 });
    expect(style.glyphs).toBeUndefined();
    expect(style.sprite).toBeUndefined();
    expect(Object.keys(style.sources as object)).toEqual([PACK_SOURCE]);
    expect(JSON.stringify(style)).not.toMatch(/https?:\/\/(?!www\.openstreetmap\.org\/copyright)/);
  });

  it("credits OpenStreetMap and stops asking for tiles deeper than the file holds", () => {
    const source = (packStyle({ url: "pmtiles://x", maxZoom: 12 }).sources as Record<string, { attribution: string; maxzoom: number }>)[PACK_SOURCE];
    expect(source.attribution).toContain("OpenStreetMap");
    expect(source.maxzoom).toBe(12);
  });
});

import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_URL, mapUrlFrom, onlineStyle, roadSign, SIGN } from "./mapStyle";

describe("the online map's own style", () => {
  for (const dark of [false, true])
    it(`is a valid MapLibre style (${dark ? "dark" : "light"})`, () => {
      expect(validateStyleMin(onlineStyle({ dark }) as never).map((e) => e.message)).toEqual([]);
    });

  it("asks for the map and nothing else: no font or picture file can be missing (MAP-14, 20, 35)", () => {
    const style = onlineStyle();
    expect(style.glyphs).toBeUndefined();
    expect(style.sprite).toBeUndefined();
    expect(JSON.stringify(style).match(/https?:\/\/[^"]+/g)).toEqual([DEFAULT_MAP_URL]);
  });

  it("is dark in dark mode (MAP-34)", () => {
    const land = (dark: boolean) => (onlineStyle({ dark }).layers as { paint: Record<string, string> }[])[0].paint["background-color"];
    expect(land(true)).not.toBe(land(false));
  });

  it("writes the road's number on a sign that stretches with it (MAP-14)", () => {
    const layer = (onlineStyle().layers as { id: string; layout: Record<string, unknown> }[]).find((l) => l.id === "road-number")!;
    expect(layer.layout).toMatchObject({ "icon-image": SIGN, "icon-text-fit": "both" });
    const { image, options } = roadSign(false);
    expect(image.data).toHaveLength(image.width * image.height * 4);
    // Clear in the corner, white in the middle
    expect(image.data[3]).toBe(0);
    expect([...image.data.slice((12 * 24 + 12) * 4, (12 * 24 + 12) * 4 + 4)]).toEqual([255, 255, 255, 255]);
    expect(options.content[2]).toBeLessThan(image.width);
  });

  it("another server is one address", () => {
    expect(mapUrlFrom("https://maps.example.com/tiles.json")).toBe("https://maps.example.com/tiles.json");
    expect(mapUrlFrom("  ")).toBe(DEFAULT_MAP_URL);
    expect(mapUrlFrom("not an address")).toBe(DEFAULT_MAP_URL);
  });
});

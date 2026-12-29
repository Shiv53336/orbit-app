import { DARK, LIGHT } from "./tripPack/style";

/**
 * The look of the online map: Orbit's own drawing of the free OpenFreeMap tiles, in the colours of the saved map
 * (lib/tripPack/style.ts), so the two are one map with and without signal, by day and in dark mode.
 *
 * Until now the whole finished style came from the map server. It was bright white in dark mode, its fonts were not the
 * app's, its road signs stood empty when their numbers had no font, and one missing picture file threw the map away.
 * This one asks for nothing but the map itself: names are drawn with the app's own font on the phone and the road signs
 * are made here (roadSign).
 *
 * THE ONE SETTING: NEXT_PUBLIC_MAP_URL, the address of the tiles' description (TileJSON) on a server that has the
 * OpenMapTiles layers. Left out, it is OpenFreeMap. See docs/PLACES.md.
 */
export const DEFAULT_MAP_URL = "https://tiles.openfreemap.org/planet";

export function mapUrlFrom(setting: string | undefined | null): string {
  const raw = (setting ?? "").trim();
  return /^https?:\/\/\S+$/.test(raw) ? raw : DEFAULT_MAP_URL;
}

export const MAP_URL = mapUrlFrom(process.env.NEXT_PUBLIC_MAP_URL);

export const MAP_SOURCE = "map";
/** The picture behind a road's number (addImage) */
export const SIGN = "orbit-sign";

const FONT = "Plus Jakarta Sans Variable";
/** MapLibre reads the weight from the first name of the list; there is no font called "Bold", so the next one is used */
const bold = ["Bold", FONT];
const semi = ["Semibold", FONT];

const NAME = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
const grow = (...stops: number[]) => ["interpolate", ["exponential", 1.6], ["zoom"], ...stops];
const size = (...stops: number[]) => ["interpolate", ["linear"], ["zoom"], ...stops];
const is = (key: string, ...values: string[]) => ["in", ["get", key], ["literal", values]];

/** "NH44;AH43" → "NH44" */
const REF = ["let", "ref", ["to-string", ["get", "ref"]], ["case", [">", ["index-of", ";", ["var", "ref"]], 0], ["slice", ["var", "ref"], 0, ["index-of", ";", ["var", "ref"]]], ["var", "ref"]]];

/** A complete MapLibre style for the online map. `tiles`: the address a reader answers for (lib/mapTiles.ts); without it MapLibre asks the server itself. */
export function onlineStyle({ dark = false, tiles }: { dark?: boolean; tiles?: string } = {}): Record<string, unknown> {
  const c = dark ? DARK : LIGHT;
  const src = (layer: string) => ({ source: MAP_SOURCE, "source-layer": layer });
  const label = (textSize: unknown, color: string, extra: Record<string, unknown> = {}, halo = 1.5) => ({
    layout: { "text-field": NAME, "text-font": [FONT], "text-size": textSize, "text-max-width": 8, "text-padding": 4, ...extra },
    paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": halo },
  });
  const line = (id: string, classes: string[], minzoom: number, color: string, width: unknown, extra: Record<string, unknown> = {}) => ({
    id,
    type: "line",
    ...src("transportation"),
    minzoom,
    filter: ["all", is("class", ...classes), ["!=", ["geometry-type"], "Polygon"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": width, ...extra },
  });
  return {
    version: 8,
    name: dark ? "Orbit map, dark" : "Orbit map",
    sources: { [MAP_SOURCE]: { type: "vector", ...(tiles ? { tiles: [tiles], maxzoom: 14 } : { url: MAP_URL }) } },
    layers: [
      { id: "background", type: "background", paint: { "background-color": c.land } },
      { id: "landcover", type: "fill", ...src("landcover"), paint: { "fill-color": ["match", ["get", "class"], "wood", c.wood, "ice", c.ice, "sand", c.sand, ["grass", "wetland"], c.park, c.land], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.6, 10, 1], "fill-antialias": false } },
      { id: "park", type: "fill", ...src("park"), paint: { "fill-color": c.park, "fill-opacity": 0.8 } },
      { id: "landuse", type: "fill", ...src("landuse"), filter: is("class", "residential", "suburb", "neighbourhood", "commercial", "industrial", "retail", "cemetery", "stadium", "pitch", "hospital", "school", "university", "college"), paint: { "fill-color": ["match", ["get", "class"], ["cemetery", "stadium", "pitch"], c.park, c.built], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 11, 1] } },
      { id: "water", type: "fill", ...src("water"), filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": c.water } },
      { id: "waterway", type: "line", ...src("waterway"), filter: ["!=", ["get", "brunnel"], "tunnel"], layout: { "line-cap": "round" }, paint: { "line-color": c.water, "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 8, ["match", ["get", "class"], "river", 0.7, 0], 14, ["match", ["get", "class"], "river", 3.5, 1.2], 18, ["match", ["get", "class"], "river", 18, 5]] } },
      { id: "runway", type: "line", ...src("aeroway"), minzoom: 10, filter: ["all", is("class", "runway", "taxiway"), ["==", ["geometry-type"], "LineString"]], paint: { "line-color": c.casing, "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 10, ["match", ["get", "class"], "runway", 1.5, 0.3], 16, ["match", ["get", "class"], "runway", 28, 8]] } },
      { id: "building", type: "fill", ...src("building"), minzoom: 14, paint: { "fill-color": c.building, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 0.85] } },
      { id: "boundary-state", type: "line", ...src("boundary"), minzoom: 4, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": c.border, "line-width": 0.8, "line-opacity": 0.6, "line-dasharray": [3, 2] } },
      { id: "boundary-country", type: "line", ...src("boundary"), filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1], ["!", ["has", "claimed_by"]]], layout: { "line-join": "round" }, paint: { "line-color": c.border, "line-width": grow(2, 0.7, 12, 2.4) } },
      // Borders that countries do not agree on are dotted, as on the server's own style
      { id: "boundary-disputed", type: "line", ...src("boundary"), filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["==", ["get", "disputed"], 1]], paint: { "line-color": c.border, "line-width": grow(2, 0.7, 12, 2.4), "line-dasharray": [1, 2] } },

      line("road-path", ["path", "track"], 13, c.path, grow(13, 0.6, 18, 3), { "line-dasharray": [2, 1.6], "line-opacity": 0.7 }),
      line("road-minor-case", ["minor", "service"], 13, c.casing, grow(13, 1.4, 18, 15)),
      line("road-second-case", ["secondary", "tertiary"], 10, c.casing, grow(10, 1.2, 18, 20)),
      line("road-main-case", ["primary", "trunk"], 7, c.casing, grow(7, 1, 18, 26)),
      line("road-motor-case", ["motorway"], 5, c.casing, grow(5, 1.2, 18, 28)),
      line("road-minor", ["minor", "service"], 12, c.minor, grow(12, 0.6, 18, 12.5)),
      line("road-second", ["secondary", "tertiary"], 9, c.minor, grow(9, 0.7, 18, 17)),
      line("road-main", ["primary", "trunk"], 6, c.major, grow(6, 0.7, 10, 1.7, 18, 22)),
      line("road-motor", ["motorway"], 5, c.highway, grow(5, 0.8, 10, 2, 18, 24)),
      line("rail", ["rail", "transit"], 9, c.rail, grow(9, 0.5, 18, 3), { "line-dasharray": [4, 3], "line-opacity": 0.7 }),
      line("ferry", ["ferry"], 7, c.waterText, 1, { "line-dasharray": [4, 3], "line-opacity": 0.6 }),

      { id: "waterway-name", type: "symbol", ...src("waterway"), minzoom: 12, filter: ["has", "name"], ...label(12, c.waterText, { "symbol-placement": "line", "text-letter-spacing": 0.06 }) },
      { id: "water-name", type: "symbol", ...src("water_name"), filter: ["==", ["geometry-type"], "Point"], ...label(size(2, 11, 10, 13), c.waterText, { "text-letter-spacing": 0.06, "text-max-width": 6 }) },
      { id: "road-name", type: "symbol", ...src("transportation_name"), minzoom: 13, filter: ["all", ["has", "name"], ["!=", ["get", "class"], "ferry"]], ...label(size(13, 11, 17, 13), c.textSoft, { "symbol-placement": "line", "text-rotation-alignment": "map", "symbol-spacing": 320 }) },
      { id: "poi", type: "symbol", ...src("poi"), minzoom: 14, filter: ["all", ["has", "name"], is("class", "attraction", "museum", "monument", "castle", "place_of_worship", "park", "zoo", "railway", "bus", "ferry_terminal", "hospital", "lodging", "beach", "viewpoint", "harbor", "aerialway", "stadium", "theatre", "art_gallery"), ["<=", ["get", "rank"], ["step", ["zoom"], 8, 15, 20, 16, 60, 17, 999]]], ...label(11.5, c.textSoft, { "text-padding": 10, "text-max-width": 7 }) },
      { id: "peak", type: "symbol", ...src("mountain_peak"), minzoom: 10, filter: ["has", "name"], ...label(11.5, c.textSoft, { "text-field": ["case", ["has", "ele"], ["concat", "▲ ", NAME, "\n", ["to-string", ["round", ["to-number", ["get", "ele"], 0]]], " m"], ["concat", "▲ ", NAME]] }) },
      { id: "airport", type: "symbol", ...src("aerodrome_label"), minzoom: 10, filter: ["has", "name"], ...label(12, c.textSoft, { "text-font": semi }) },
      {
        id: "road-number",
        type: "symbol",
        ...src("transportation_name"),
        minzoom: 7,
        filter: ["all", ["has", "ref"], ["<=", ["length", REF], 7], is("class", "motorway", "trunk", "primary")],
        layout: {
          "text-field": REF,
          "text-font": bold,
          "text-size": 10,
          "symbol-placement": ["step", ["zoom"], "point", 9, "line"],
          "symbol-spacing": 280,
          "text-rotation-alignment": "viewport",
          "icon-rotation-alignment": "viewport",
          "icon-image": SIGN,
          "icon-text-fit": "both",
          "icon-text-fit-padding": [2, 4, 2, 4],
          "text-padding": 24,
          "icon-padding": 24,
        },
        paint: { "text-color": dark ? c.text : "#4a4433" },
      },
      { id: "place-small", type: "symbol", ...src("place"), minzoom: 10, filter: is("class", "village", "hamlet", "suburb", "quarter", "neighbourhood", "isolated_dwelling"), ...label(size(10, 11.5, 15, 14), c.textSoft, { "symbol-sort-key": ["to-number", ["get", "rank"], 99] }) },
      { id: "place-town", type: "symbol", ...src("place"), minzoom: 7, filter: ["==", ["get", "class"], "town"], ...label(size(7, 11.5, 14, 16), c.text, { "text-font": semi, "symbol-sort-key": ["to-number", ["get", "rank"], 99] }) },
      { id: "place-state", type: "symbol", ...src("place"), minzoom: 4, maxzoom: 8, filter: is("class", "state", "province"), ...label(size(4, 10, 8, 12), c.textSoft, { "text-transform": "uppercase", "text-letter-spacing": 0.1 }) },
      { id: "place-city", type: "symbol", ...src("place"), minzoom: 3, filter: ["==", ["get", "class"], "city"], ...label(size(3, 11.5, 7, 14, 13, 20), c.text, { "text-font": bold, "symbol-sort-key": ["to-number", ["get", "rank"], 99] }, 1.8) },
      { id: "place-country", type: "symbol", ...src("place"), maxzoom: 8, filter: ["==", ["get", "class"], "country"], ...label(size(1, 10, 6, 16), c.textSoft, { "text-font": bold, "text-transform": "uppercase", "text-letter-spacing": 0.08, "symbol-sort-key": ["to-number", ["get", "rank"], 99] }) },
    ],
  };
}

/** The sign a road's number stands on: a small plate that stretches with the number. Drawn here, so no picture file can be missing. */
export function roadSign(dark: boolean): { image: { width: number; height: number; data: Uint8ClampedArray }; options: { pixelRatio: number; stretchX: [number, number][]; stretchY: [number, number][]; content: [number, number, number, number] } } {
  const px = 2;
  const w = 24;
  const h = 24;
  const r = 7;
  const [fill, edge] = dark ? [[43, 56, 87], [109, 120, 146]] : [[255, 255, 255], [178, 165, 128]];
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // How far inside the rounded plate this dot is (px)
      const dx = Math.max(r - x - 0.5, x + 0.5 - (w - r), 0);
      const dy = Math.max(r - y - 0.5, y + 0.5 - (h - r), 0);
      const inside = dx && dy ? r - Math.hypot(dx, dy) : Math.min(x + 0.5, y + 0.5, w - x - 0.5, h - y - 0.5);
      const colour = inside < 2 ? edge : fill;
      data.set([...colour, Math.round(255 * Math.max(0, Math.min(1, inside + 0.5)))], (y * w + x) * 4);
    }
  return { image: { width: w, height: h, data }, options: { pixelRatio: px, stretchX: [[r + 1, w - r - 1]], stretchY: [[r + 1, h - r - 1]], content: [4, 3, w - 4, h - 3] } };
}

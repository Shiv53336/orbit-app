/**
 * The look of a saved map. It is drawn from the pack alone:
 *  - no "glyphs" address, so MapLibre draws every label with the phone's own font (nothing to fetch),
 *  - no sprite, so there are no picture icons to fetch either: places are dots and words.
 * Layer and field names are those of the Protomaps basemap (the planet file the pack server cuts from).
 * About 25 layers, not the hundred-plus of the online style: it draws fast on a cheap phone.
 */
export const PACK_SOURCE = "pack";

export interface Palette {
  land: string;
  park: string;
  wood: string;
  ice: string;
  sand: string;
  built: string;
  water: string;
  building: string;
  path: string;
  minor: string;
  major: string;
  highway: string;
  casing: string;
  rail: string;
  border: string;
  text: string;
  textSoft: string;
  waterText: string;
  halo: string;
}

export const LIGHT: Palette = {
  land: "#f4f1ea",
  park: "#dfe9d3",
  wood: "#d3e2c8",
  ice: "#eef5f8",
  sand: "#efe6cf",
  built: "#ebe7de",
  water: "#bcd6ea",
  building: "#e2dccf",
  path: "#9a6b3f",
  minor: "#ffffff",
  major: "#fbe6ae",
  highway: "#f2c45c",
  casing: "#d8d1c2",
  rail: "#8b8f99",
  border: "#9aa3b5",
  text: "#1f2937",
  textSoft: "#565d6b",
  waterText: "#3f6f95",
  halo: "#ffffff",
};

export const DARK: Palette = {
  land: "#111a2c",
  park: "#15283a",
  wood: "#14303a",
  ice: "#22314d",
  sand: "#2a2a2c",
  built: "#16203a",
  water: "#1b446b",
  building: "#1c2742",
  path: "#d6a36c",
  minor: "#2b3857",
  major: "#5b5132",
  highway: "#8a7333",
  casing: "#0b1220",
  rail: "#6d7892",
  border: "#5a6785",
  text: "#eef2f8",
  textSoft: "#9aa6bd",
  waterText: "#8fb8dc",
  halo: "#0b1220",
};

const NAME = ["coalesce", ["get", "name:en"], ["get", "name"]];
const grow = (...stops: number[]) => ["interpolate", ["exponential", 1.6], ["zoom"], ...stops];

export interface PackStyleOptions {
  /** The address MapLibre asks the pack reader for, e.g. "pmtiles://orbit-pack-abc" */
  url: string;
  dark?: boolean;
  /** Deepest zoom in the file: MapLibre stretches those tiles when the user zooms further in */
  maxZoom?: number;
}

/** A complete MapLibre style object for one saved map file. */
export function packStyle({ url, dark = false, maxZoom }: PackStyleOptions): Record<string, unknown> {
  const c = dark ? DARK : LIGHT;
  const src = (layer: string) => ({ source: PACK_SOURCE, "source-layer": layer });
  const label = (size: unknown, color: string, extra: Record<string, unknown> = {}) => ({
    layout: { "text-field": NAME, "text-font": ["sans-serif"], "text-size": size, "text-max-width": 8, ...extra },
    paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.4 },
  });
  return {
    version: 8,
    name: "Orbit saved map",
    sources: { [PACK_SOURCE]: { type: "vector", url, ...(maxZoom != null ? { maxzoom: maxZoom } : {}), attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>' } },
    layers: [
      { id: "background", type: "background", paint: { "background-color": c.water } },
      { id: "earth", type: "fill", ...src("earth"), filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": c.land } },
      { id: "landcover", type: "fill", ...src("landcover"), paint: { "fill-color": ["match", ["get", "kind"], "glacier", c.ice, "barren", c.land, "urban_area", c.built, "farmland", c.land, "grassland", c.park, "scrub", c.park, c.wood], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, 1, 8, 0] } },
      {
        id: "landuse",
        type: "fill",
        ...src("landuse"),
        filter: ["in", ["get", "kind"], ["literal", ["national_park", "park", "protected_area", "nature_reserve", "forest", "wood", "scrub", "grassland", "grass", "glacier", "sand", "beach", "cemetery", "golf_course", "residential", "industrial", "aerodrome"]]],
        paint: {
          "fill-color": ["match", ["get", "kind"], ["forest", "wood"], c.wood, "glacier", c.ice, ["sand", "beach"], c.sand, ["residential", "industrial", "aerodrome"], c.built, c.park],
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0, 10, 1],
        },
      },
      { id: "water", type: "fill", ...src("water"), filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": c.water } },
      { id: "water-stream", type: "line", ...src("water"), minzoom: 13, filter: ["all", ["==", ["geometry-type"], "LineString"], ["in", ["get", "kind"], ["literal", ["stream", "canal", "ditch", "drain"]]]], paint: { "line-color": c.water, "line-width": 0.8 } },
      { id: "water-river", type: "line", ...src("water"), minzoom: 8, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "kind"], "river"]], paint: { "line-color": c.water, "line-width": grow(8, 0.6, 12, 1.6, 18, 12) } },
      { id: "buildings", type: "fill", ...src("buildings"), minzoom: 14, paint: { "fill-color": c.building, "fill-opacity": 0.8 } },
      { id: "boundaries", type: "line", ...src("boundaries"), paint: { "line-color": c.border, "line-width": ["case", ["<=", ["to-number", ["get", "kind_detail"], 9], 2], 1, 0.5], "line-dasharray": [3, 2] } },
      { id: "roads-runway", type: "line", ...src("roads"), minzoom: 10, filter: ["all", ["==", ["get", "kind"], "aeroway"], ["==", ["get", "kind_detail"], "runway"]], paint: { "line-color": c.casing, "line-width": grow(10, 1, 14, 6, 18, 60) } },
      { id: "roads-minor-case", type: "line", ...src("roads"), minzoom: 12, filter: ["==", ["get", "kind"], "minor_road"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.casing, "line-width": grow(12, 1, 15, 3.4, 18, 14) } },
      { id: "roads-major-case", type: "line", ...src("roads"), minzoom: 8, filter: ["==", ["get", "kind"], "major_road"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.casing, "line-width": grow(8, 0.8, 12, 2.8, 15, 5, 18, 17) } },
      { id: "roads-highway-case", type: "line", ...src("roads"), minzoom: 5, filter: ["==", ["get", "kind"], "highway"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.casing, "line-width": grow(5, 0.8, 12, 3.2, 15, 7, 18, 19) } },
      { id: "roads-path", type: "line", ...src("roads"), minzoom: 11, filter: ["in", ["get", "kind"], ["literal", ["path", "other"]]], layout: { "line-cap": "round" }, paint: { "line-color": c.path, "line-width": grow(11, 0.7, 14, 1.4, 18, 4), "line-dasharray": [2, 1.5] } },
      { id: "roads-rail", type: "line", ...src("roads"), minzoom: 8, filter: ["==", ["get", "kind"], "rail"], paint: { "line-color": c.rail, "line-width": grow(8, 0.5, 18, 4), "line-dasharray": [4, 3] } },
      { id: "roads-minor", type: "line", ...src("roads"), minzoom: 11, filter: ["==", ["get", "kind"], "minor_road"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.minor, "line-width": grow(11, 0.4, 15, 2.2, 18, 11) } },
      { id: "roads-major", type: "line", ...src("roads"), minzoom: 7, filter: ["==", ["get", "kind"], "major_road"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.major, "line-width": grow(7, 0.5, 12, 1.8, 15, 3.4, 18, 13) } },
      { id: "roads-highway", type: "line", ...src("roads"), minzoom: 4, filter: ["==", ["get", "kind"], "highway"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.highway, "line-width": grow(4, 0.5, 12, 2, 15, 5, 18, 15) } },
      { id: "water-label", type: "symbol", ...src("water"), minzoom: 10, filter: ["all", ["has", "name"], ["!=", ["geometry-type"], "LineString"]], ...label(12, c.waterText, { "text-letter-spacing": 0.08 }) },
      { id: "river-label", type: "symbol", ...src("water"), minzoom: 11, filter: ["all", ["has", "name"], ["==", ["geometry-type"], "LineString"]], ...label(12, c.waterText, { "symbol-placement": "line", "text-letter-spacing": 0.08 }) },
      { id: "roads-label", type: "symbol", ...src("roads"), minzoom: 13, filter: ["all", ["has", "name"], ["in", ["get", "kind"], ["literal", ["highway", "major_road", "minor_road", "path"]]]], ...label(11, c.textSoft, { "symbol-placement": "line", "symbol-spacing": 350 }) },
      { id: "park-label", type: "symbol", ...src("landuse"), minzoom: 9, filter: ["all", ["has", "name"], ["in", ["get", "kind"], ["literal", ["national_park", "protected_area", "nature_reserve", "glacier"]]]], ...label(11, c.textSoft) },
      {
        id: "pois",
        type: "symbol",
        ...src("pois"),
        minzoom: 9,
        filter: ["all", ["has", "name"], ["in", ["get", "kind"], ["literal", ["peak", "attraction", "aerodrome", "station", "bus_stop", "ferry_terminal", "hospital", "toilets", "drinking_water", "museum", "park", "beach", "viewpoint", "alpine_hut", "camp_site"]]], [">=", ["zoom"], ["to-number", ["get", "min_zoom"], 12]]],
        ...label(11, c.textSoft, { "text-field": ["case", ["all", ["==", ["get", "kind"], "peak"], ["has", "elevation"]], ["concat", NAME, "\n", ["to-string", ["get", "elevation"]], " m"], NAME], "text-offset": [0, 0.4], "text-anchor": "top" }),
      },
      { id: "pois-dot", type: "circle", ...src("pois"), minzoom: 9, filter: ["all", ["has", "name"], ["in", ["get", "kind"], ["literal", ["peak", "attraction", "hospital", "viewpoint", "alpine_hut"]]], [">=", ["zoom"], ["to-number", ["get", "min_zoom"], 12]]], paint: { "circle-radius": 2.5, "circle-color": c.textSoft } },
      { id: "places-small", type: "symbol", ...src("places"), minzoom: 9, filter: ["all", ["==", ["get", "kind"], "locality"], [">", ["to-number", ["get", "min_zoom"], 0], 8]], ...label(["interpolate", ["linear"], ["zoom"], 9, 11, 14, 14], c.text, { "symbol-sort-key": ["to-number", ["get", "min_zoom"], 20] }) },
      { id: "places-big", type: "symbol", ...src("places"), filter: ["all", ["==", ["get", "kind"], "locality"], ["<=", ["to-number", ["get", "min_zoom"], 0], 8]], ...label(["interpolate", ["linear"], ["zoom"], 4, 12, 12, 17], c.text, { "symbol-sort-key": ["to-number", ["get", "min_zoom"], 20], "text-font": ["sans-serif-bold"] }) },
      { id: "places-region", type: "symbol", ...src("places"), maxzoom: 8, filter: ["in", ["get", "kind"], ["literal", ["country", "region"]]], ...label(12, c.textSoft, { "text-transform": "uppercase", "text-letter-spacing": 0.1 }) },
    ],
  };
}

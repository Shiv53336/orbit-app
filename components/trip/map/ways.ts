import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import type { MapDay } from "@/lib/mapMarkers";
import type { LatLng } from "@/lib/types";

/** One line of the route, ready to draw */
export interface Way {
  line: LatLng[];
  color: string;
  width: number;
  /** road: a road the group follows. dash: a flight, train, boat or walk. guess: straight, since the road isn't known. */
  kind: "road" | "dash" | "guess";
  /** The group has been over it */
  done: boolean;
  /** Another day than the picked one */
  dim: boolean;
}

/** How strong the lines of the other days are while one day is picked */
export const dimmed = 0.28;

/** The route's lines, the picked day's last so they lie on top */
export function waysOf(days: MapDay[], focus: number | null): Way[] {
  return days
    .flatMap((d) => {
      const dim = focus !== null && focus !== d.day;
      const legs = d.legs ?? [{ line: d.line ?? d.points.map((p) => p.coords), dashed: false }];
      return legs
        .filter((l) => l.line.length >= 2)
        .map((l): Way => ({ line: l.line, color: d.color, width: dim ? 3 : focus === d.day ? 5 : 4, kind: l.dashed ? "dash" : l.guess ? "guess" : "road", done: !!l.done && !dim, dim }));
    })
    .sort((a, b) => Number(b.dim) - Number(a.dim));
}

/** The name of the lines on the real map */
export const WAYS = "orbit-ways";
const IDS = ["orbit-ways-case", "orbit-ways-road", "orbit-ways-dash", "orbit-ways-guess"];

/** The lines on the real map: over its roads, under its names */
export function drawWays(map: MLMap, ways: Way[], dark: boolean): void {
  const data = {
    type: "FeatureCollection" as const,
    features: ways.map((w, i) => ({
      type: "Feature" as const,
      properties: { color: w.color, width: w.width, kind: w.kind, at: i, dim: w.dim, opacity: w.dim ? dimmed : w.done ? 0.5 : 1 },
      geometry: { type: "LineString" as const, coordinates: w.line.map((c) => [c.lng, c.lat]) },
    })),
  };
  const src = map.getSource(WAYS) as GeoJSONSource | undefined;
  if (src) {
    src.setData(data);
    if (map.getLayer(IDS[0])) return;
  } else map.addSource(WAYS, { type: "geojson", data });
  const before = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  const sort = { "line-join": "round" as const, "line-sort-key": ["get", "at"] as never };
  const paint = { "line-color": ["get", "color"] as never, "line-width": ["get", "width"] as never, "line-opacity": ["get", "opacity"] as never };
  const kind = (k: string) => ["==", ["get", "kind"], k] as never;
  map.addLayer({ id: IDS[0], type: "line", source: WAYS, filter: ["!", ["get", "dim"]], layout: { ...sort, "line-cap": "round" }, paint: { "line-color": dark ? "#0b1220" : "#ffffff", "line-width": ["+", ["get", "width"], 4], "line-opacity": 0.9 } }, before);
  map.addLayer({ id: IDS[1], type: "line", source: WAYS, filter: kind("road"), layout: { ...sort, "line-cap": "round" }, paint }, before);
  map.addLayer({ id: IDS[2], type: "line", source: WAYS, filter: kind("dash"), layout: { ...sort, "line-cap": "butt" }, paint: { ...paint, "line-dasharray": [1.6, 1.3] } }, before);
  map.addLayer({ id: IDS[3], type: "line", source: WAYS, filter: kind("guess"), layout: { ...sort, "line-cap": "round" }, paint: { ...paint, "line-dasharray": [0, 1.9] } }, before);
}

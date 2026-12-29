import { FRESH_MS } from "./location/rollcall";
import { fmtAge, fmtMeters } from "./location/distance";
import { isRough } from "./location/fixes";
import type { Fix } from "./location/types";
import type { LatLng } from "./types";
import type { DistanceUnit } from "./units";

/**
 * What a map can show on top of the route: my own dot, the spot a finger is at on the height graph,
 * the places near a stop, the meeting point, and the people who share where they are. The route itself
 * (lib/mapMarkers.ts) knows nothing of these. Data and words only; components/trip/map/Marks.tsx draws it.
 */

/** here, way (on the way), far: a position from the last few minutes. old: seen a while ago, drawn faded with its age. */
export type MarkTone = "here" | "way" | "far" | "old";

export interface MapMark {
  id: string;
  coords: LatLng;
  /** near: a place near a stop, numbered. other: a stop of the day beside the pin being placed, a small dot. meeting: the meeting point's flag. person, leader, bus: someone's shared position. */
  kind: "near" | "other" | "meeting" | "person" | "leader" | "bus";
  /** The number or initials inside */
  text?: string;
  /** Shown under the mark */
  name?: string;
  /** For screen readers: the whole of what the mark says */
  label: string;
  tone?: MarkTone;
  /** Metres: draws the area the reading could be in */
  area?: number;
  /** The reading is only an area: no dot is drawn, just the area and the name */
  rough?: boolean;
}

export interface MyDot {
  coords: LatLng;
  accuracy: number;
  /** An area, not a point: no dot */
  rough: boolean;
  /** Read in the last few minutes. False: drawn grey */
  current: boolean;
  /** How old it is, once it is over a minute: "4 min ago" */
  age: string | null;
  label: string;
}

export interface MapView {
  /** The map moves once for each new key */
  key: string;
  points: LatLng[];
  /** The part of the map, from the bottom, that something else covers (px) */
  bottom?: number;
  /** Go back to where the map was when this view ends */
  back?: boolean;
}

export interface MapExtras {
  me?: MyDot | null;
  scrub?: LatLng | null;
  marks?: MapMark[];
  view?: MapView | null;
}

/** My own reading as a dot, with its age and how sure it is. Nothing here leaves the phone. */
export function myDot(fix: Fix | null, now: number, unit?: DistanceUnit): MyDot | null {
  if (!fix) return null;
  const age = now - fix.at;
  const rough = isRough(fix);
  const current = age <= FRESH_MS;
  const old = age > 60_000 ? fmtAge(age) : null;
  const sure = `within ${fmtMeters(fix.accuracy, unit)}`;
  const label = current ? (rough ? `You are somewhere ${sure}` : `You are here, ${sure}`) : `You were here ${fmtAge(age)}, ${sure}`;
  return { coords: { lat: fix.lat, lng: fix.lng }, accuracy: fix.accuracy, rough, current, age: old, label: current && old ? `${label}, ${old}` : label };
}

/** A circle of `metres` round a point, as a closed ring for the map ([lng, lat]) */
export function ring(c: LatLng, metres: number, steps = 48): [number, number][] {
  const dLat = metres / 110_574;
  const dLng = metres / (111_320 * Math.max(0.01, Math.cos((c.lat * Math.PI) / 180)));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * 2 * Math.PI;
    return [c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)];
  });
}

/** "AK" from "Asha Kulkarni" */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => Array.from(w)[0]?.toUpperCase() ?? "").join("");
}

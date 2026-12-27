import { sortStops } from "../dates";
import type { Day } from "../types";
import { pointsOf } from "./codec";

/**
 * A day's saved track, or the whole trip's, back out as a GPX 1.1 file that Garmin, Gaia, OsmAnd
 * and the rest can open. It is the light copy Orbit keeps, not the original recording: no times,
 * and the line is within the tolerance it was saved with.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const deg = (n: number) => n.toFixed(5);

/** `only`: a 1-based day number for one day; left out, every day that has a track. */
export function toGpx(trip: { name: string; days: Day[] }, only?: number): string {
  const picked = trip.days.map((d, i) => ({ d, n: i + 1 })).filter(({ d, n }) => d.track && (only === undefined || n === only));
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Orbit" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${esc(only === undefined ? trip.name : `${trip.name}, Day ${only}`)}</name></metadata>`,
  ];
  // The pinned stops of those days, as waypoints
  for (const { d } of picked)
    for (const s of sortStops(d.stops))
      if (s.coords) out.push(`  <wpt lat="${deg(s.coords.lat)}" lon="${deg(s.coords.lng)}"><name>${esc(s.place)}</name></wpt>`);
  for (const { d, n } of picked) {
    out.push("  <trk>", `    <name>${esc(`Day ${n}${d.title ? `: ${d.title}` : ""}`)}</name>`, "    <trkseg>");
    for (const p of pointsOf(d.track!)) out.push(p.ele === undefined ? `      <trkpt lat="${deg(p.lat)}" lon="${deg(p.lng)}"/>` : `      <trkpt lat="${deg(p.lat)}" lon="${deg(p.lng)}"><ele>${Math.round(p.ele)}</ele></trkpt>`);
    out.push("    </trkseg>", "  </trk>");
  }
  out.push("</gpx>", "");
  return out.join("\n");
}

/** "everest-base-camp-day-2.gpx" */
export function gpxFileName(tripName: string, only?: number): string {
  const slug = tripName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "trip";
  return `${slug}${only === undefined ? "" : `-day-${only}`}.gpx`;
}

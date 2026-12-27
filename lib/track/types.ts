/**
 * The organiser's own recorded track (lib/track). Trail data in open maps is thin in India and
 * Nepal, so the line the organiser walked is the reliable one: Orbit keeps a light copy of it on
 * each day of the trip, where it is saved with the plan and works with no signal.
 */

/** One recorded position. `ele` is metres above sea level, `time` is ms since 1970 (UTC). */
export interface TrackPoint {
  lat: number;
  lng: number;
  ele?: number;
  time?: number;
}

/** A named place in the file (a GPX waypoint, a KML point) */
export interface TrackWaypoint extends TrackPoint {
  name: string;
}

/** One track or route of the file; its segments are joined in order */
export interface TrackPart {
  name: string;
  points: TrackPoint[];
}

/** What a GPX or KML file holds, before any cleaning */
export interface TrackFile {
  kind: "gpx" | "kml";
  /** The name written inside the file, else the file's own name */
  name: string;
  /** The file's own name ("namche.gpx"); empty when it came without one */
  fileName: string;
  parts: TrackPart[];
  waypoints: TrackWaypoint[];
  /** True when the lines come from routes (planned points) and not from recorded tracks */
  planned: boolean;
}

/**
 * A day's track as it is saved on the day (Day.track): about 1.5 KB for a full trekking day.
 * Distance, climb and descent are measured on the cleaned full recording; the line and the
 * heights are the simplified copy.
 */
export interface DayTrack {
  /** The path as an encoded polyline, precision 5 (about 1 m), the format lib/roads.ts uses */
  line: string;
  /** Smoothed height in whole metres at each point of `line` (lib/track/codec.ts). Missing: the file had no heights. */
  ele?: string;
  /** Kilometres along the track, one decimal */
  km: number;
  /** Metres climbed and descended. Missing with `ele`. */
  up?: number;
  down?: number;
  /** Minutes on the move in the recording, when the file had times */
  minutes?: number;
  /** The file it came from, for the organiser ("namche.gpx") */
  src?: string;
}

/** Height against distance, both in metres: what the height graph draws. From a track or from a router. */
export interface HeightProfile {
  /** Metres from the start, rising */
  d: number[];
  /** Metres above sea level at each */
  h: number[];
}

/** A problem with the file, worded for the screen */
export class TrackError extends Error {}

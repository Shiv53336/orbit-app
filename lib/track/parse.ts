import { TrackError, type TrackFile, type TrackPart, type TrackPoint, type TrackWaypoint } from "./types";
import { all, kid, kids, parseXml, textOf, type XmlNode } from "./xml";

/**
 * Reads a GPX file (tracks, routes, waypoints) or a KML file (lines, gx:Track, points) into
 * plain points. Nothing is cleaned here: see clean.ts.
 */

/** Files over this are refused before they are read: a multi-week recording is 2 to 8 MB. */
export const MAX_TRACK_FILE_BYTES = 25 * 1024 * 1024;

const TRACK_NAME = /\.(gpx|kml|kmz)$/i;
const TRACK_MIME = /gpx|vnd\.google-earth/i;

/** Does this look like a track file? By name first: phones often give GPX a generic type. */
export function isTrackFile(name: string, mime = ""): boolean {
  return TRACK_NAME.test(name.trim()) || TRACK_MIME.test(mime);
}

const num = (s: string | undefined): number | undefined => {
  if (s == null || s.trim() === "") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};

const when = (s: string): number | undefined => {
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : undefined;
};

function gpxPoint(node: XmlNode): TrackPoint | null {
  const lat = num(node.attrs.lat);
  const lng = num(node.attrs.lon);
  if (lat === undefined || lng === undefined) return null;
  const p: TrackPoint = { lat, lng };
  const ele = num(textOf(kid(node, "ele")));
  if (ele !== undefined) p.ele = ele;
  const time = when(textOf(kid(node, "time")));
  if (time !== undefined) p.time = time;
  return p;
}

const points = (nodes: XmlNode[]): TrackPoint[] => nodes.map(gpxPoint).filter((p): p is TrackPoint => !!p);

function fromGpx(root: XmlNode, fileName: string): TrackFile {
  const tracks: TrackPart[] = kids(root, "trk")
    .map((trk) => ({ name: textOf(kid(trk, "name")), points: kids(trk, "trkseg").flatMap((seg) => points(kids(seg, "trkpt"))) }))
    .filter((t) => t.points.length > 0);
  const routes: TrackPart[] = kids(root, "rte")
    .map((rte) => ({ name: textOf(kid(rte, "name")), points: points(kids(rte, "rtept")) }))
    .filter((t) => t.points.length > 0);
  const waypoints: TrackWaypoint[] = kids(root, "wpt")
    .map((w) => {
      const p = gpxPoint(w);
      return p ? { ...p, name: textOf(kid(w, "name")) } : null;
    })
    .filter((w): w is TrackWaypoint => !!w);
  const name = textOf(kid(kid(root, "metadata") ?? root, "name")) || tracks[0]?.name || routes[0]?.name || fileName;
  // A recorded track is the real line; routes are used only when the file has no track
  return { kind: "gpx", name, fileName, parts: tracks.length ? tracks : routes, waypoints, planned: !tracks.length && routes.length > 0 };
}

/** KML writes "lng,lat,height" triples separated by spaces */
function kmlCoords(text: string): TrackPoint[] {
  const out: TrackPoint[] = [];
  for (const triple of text.trim().split(/\s+/)) {
    const [lng, lat, ele] = triple.split(",").map((x) => num(x));
    if (lat === undefined || lng === undefined) continue;
    out.push(ele !== undefined ? { lat, lng, ele } : { lat, lng });
  }
  return out;
}

function fromKml(root: XmlNode, fileName: string): TrackFile {
  const parts: TrackPart[] = [];
  const waypoints: TrackWaypoint[] = [];
  for (const mark of all(root, "Placemark")) {
    const name = textOf(kid(mark, "name"));
    for (const line of all(mark, "LineString")) {
      const pts = kmlCoords(textOf(kid(line, "coordinates")));
      if (pts.length > 1) parts.push({ name, points: pts });
    }
    // A recorded track: <when> and <gx:coord> in pairs, "lng lat height"
    for (const track of all(mark, "Track")) {
      const times = kids(track, "when").map((w) => when(textOf(w)));
      const pts: TrackPoint[] = [];
      kids(track, "coord").forEach((c, i) => {
        const [lng, lat, ele] = textOf(c).split(/\s+/).map((x) => num(x));
        if (lat === undefined || lng === undefined) return;
        const p: TrackPoint = { lat, lng };
        if (ele !== undefined) p.ele = ele;
        if (times[i] !== undefined) p.time = times[i];
        pts.push(p);
      });
      if (pts.length > 1) parts.push({ name, points: pts });
    }
    const point = kid(mark, "Point");
    const at = point ? kmlCoords(textOf(kid(point, "coordinates")))[0] : undefined;
    if (at) waypoints.push({ ...at, name });
  }
  const doc = kid(root, "Document") ?? root;
  return { kind: "kml", fileName, name: textOf(kid(doc, "name")) || parts[0]?.name || fileName, parts, waypoints, planned: false };
}

/** Reads the text of a GPX or KML file. Throws TrackError with a sentence for the screen. */
export function parseTrack(text: string, fileName = ""): TrackFile {
  let root: XmlNode;
  try {
    root = parseXml(text);
  } catch {
    throw new TrackError("That file isn't a GPX or KML track.");
  }
  const clean = fileName.replace(/^.*[\\/]/, "").trim();
  const file = root.name === "gpx" ? fromGpx(root, clean) : root.name === "kml" || all(root, "Placemark").length ? fromKml(root, clean) : null;
  if (!file) throw new TrackError("That file isn't a GPX or KML track.");
  if (!file.parts.length) throw new TrackError(file.waypoints.length ? "That file has places but no track line." : "That file has no track in it.");
  return file;
}

/** UTF-8 unless the file starts with a UTF-16 mark (some Windows tools write GPX that way) */
function decode(bytes: Uint8Array): string {
  const utf16 = bytes.length > 1 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
  return new TextDecoder(utf16 ? (bytes[0] === 0xff ? "utf-16le" : "utf-16be") : "utf-8").decode(bytes);
}

/**
 * Reads a file picked on the phone or shared into the app (lib/shareIn.ts gives a File).
 * A .kmz is a zipped KML: the first .kml (or .gpx) inside is read.
 */
export async function readTrackFile(file: Blob & { name?: string }): Promise<TrackFile> {
  if (file.size > MAX_TRACK_FILE_BYTES) throw new TrackError("That file is too big. Export one trek at a time.");
  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
  let name = file.name ?? "";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const { unzipSync } = await import("fflate");
    let inner: [string, Uint8Array] | undefined;
    try {
      const entries = Object.entries(unzipSync(bytes, { filter: (f) => /\.(kml|gpx)$/i.test(f.name) }));
      inner = entries.find(([n]) => /\.kml$/i.test(n)) ?? entries[0];
    } catch {
      inner = undefined;
    }
    if (!inner) throw new TrackError("That file isn't a GPX or KML track.");
    name = name || inner[0];
    bytes = inner[1];
  }
  return parseTrack(decode(bytes), name);
}

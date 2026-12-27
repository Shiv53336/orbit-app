import type { TrackPoint } from "./types";

/**
 * Made-up recordings for the tests, in the real shape of GPX and KML files. They are not real
 * tracks: how the code does on files from a Garmin, Strava or Wikiloc has to be checked with one.
 */

/** A repeatable random number, so a failing test fails the same way every time */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface FakeDay {
  from: { lat: number; lng: number; ele: number };
  to: { lat: number; lng: number; ele: number };
  /** ms since 1970 at the first point */
  start: number;
  /** Seconds between points */
  every?: number;
  /** Walking speed, metres a second */
  speed?: number;
  /** Random height error of each point, metres either way */
  noise?: number;
  /** How far the trail wanders off the straight line, metres */
  wander?: number;
}

/** A winding walk from one place to another, recorded at a steady pace with noisy heights */
export function fakeDay(d: FakeDay, rand: () => number): TrackPoint[] {
  const every = d.every ?? 5;
  const speed = d.speed ?? 0.9;
  const kx = 111_320 * Math.cos((d.from.lat * Math.PI) / 180);
  const straight = Math.hypot((d.to.lng - d.from.lng) * kx, (d.to.lat - d.from.lat) * 110_574);
  // The trail is about 1.35 times the straight line, like a valley path
  const n = Math.max(2, Math.round((straight * 1.35) / (speed * every)));
  const wander = d.wander ?? 220;
  const out: TrackPoint[] = [];
  const phase = rand() * 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const side = Math.sin(t * Math.PI) * (Math.sin(t * 9 + phase) * wander + Math.sin(t * 31 + phase) * wander * 0.25);
    // Sideways, at right angles to the straight line
    const dx = (d.to.lng - d.from.lng) * kx;
    const dy = (d.to.lat - d.from.lat) * 110_574;
    const len = Math.hypot(dx, dy) || 1;
    const lat = d.from.lat + (d.to.lat - d.from.lat) * t + ((dx / len) * side) / 110_574 + (rand() - 0.5) * 0.00003;
    const lng = d.from.lng + (d.to.lng - d.from.lng) * t - ((dy / len) * side) / kx + (rand() - 0.5) * 0.00003;
    const ele = d.from.ele + (d.to.ele - d.from.ele) * t + (rand() - 0.5) * 2 * (d.noise ?? 3);
    out.push({ lat, lng, ele, time: d.start + i * every * 1000 });
  }
  return out;
}

const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");

/** Points as a GPX 1.1 file, the way a Garmin writes it (with an extensions block to skip over) */
export function gpxOf(tracks: { name: string; points: TrackPoint[] }[], waypoints: { name: string; lat: number; lng: number }[] = []): string {
  const pt = (p: TrackPoint) =>
    `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${p.ele === undefined ? "" : `<ele>${p.ele.toFixed(1)}</ele>`}${p.time === undefined ? "" : `<time>${iso(p.time)}</time>`}<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>121</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>`;
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>',
    '<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1" creator="Made-up device" version="1.1">',
    "<metadata><name>Khumbu &amp; back</name><time>2026-03-14T02:00:00Z</time></metadata>",
    ...waypoints.map((w) => `<wpt lat="${w.lat}" lon="${w.lng}"><name>${w.name}</name><sym>Flag</sym></wpt>`),
    ...tracks.map((t) => `<trk><name>${t.name}</name><type>hiking</type><trkseg>${t.points.map(pt).join("\n")}</trkseg></trk>`),
    "</gpx>",
  ].join("\n");
}

/** The Khumbu's villages, about where they are (for made-up treks only) */
export const KHUMBU = {
  lukla: { lat: 27.6869, lng: 86.7298, ele: 2860 },
  phakding: { lat: 27.7403, lng: 86.7128, ele: 2610 },
  namche: { lat: 27.8069, lng: 86.714, ele: 3440 },
  tengboche: { lat: 27.8362, lng: 86.7644, ele: 3860 },
  dingboche: { lat: 27.8923, lng: 86.8314, ele: 4410 },
  lobuche: { lat: 27.9485, lng: 86.8104, ele: 4940 },
  gorakshep: { lat: 27.9809, lng: 86.8285, ele: 5164 },
  pheriche: { lat: 27.8937, lng: 86.8205, ele: 4371 },
} as const;

/** 05:15 Nepal time on a day in March 2027, in ms */
export const dawn = (day: number) => Date.UTC(2027, 2, 14 + day, 0, 0, 0) - 30 * 60_000;

/** Fourteen days up to Gorak Shep and back, two of them rest days with a short loop walk */
export function fakeTrek(rand = rng(7)): { days: TrackPoint[][]; stops: { lat: number; lng: number; ele: number }[] } {
  const K = KHUMBU;
  type At = { lat: number; lng: number; ele: number };
  const legs: [At, At][] = [
    [K.lukla, K.phakding],
    [K.phakding, K.namche],
    [K.namche, K.namche],
    [K.namche, K.tengboche],
    [K.tengboche, K.dingboche],
    [K.dingboche, K.dingboche],
    [K.dingboche, K.lobuche],
    [K.lobuche, K.gorakshep],
    [K.gorakshep, K.pheriche],
    [K.pheriche, K.tengboche],
    [K.tengboche, K.namche],
    [K.namche, K.phakding],
    [K.phakding, K.lukla],
    [K.lukla, K.lukla],
  ];
  const days = legs.map(([a, b], i) => {
    if (a !== b) return fakeDay({ from: a, to: b, start: dawn(i) }, rand);
    // A rest day: up to a viewpoint 1.5 km away and 350 m higher, and back
    const top = { lat: a.lat + 0.012, lng: a.lng + 0.006, ele: a.ele + 350 };
    const up = fakeDay({ from: a, to: top, start: dawn(i) + 3 * 3600_000 }, rand);
    const down = fakeDay({ from: top, to: a, start: up[up.length - 1].time! + 20 * 60_000 }, rand);
    return [...up, ...down];
  });
  return { days, stops: legs.map(([, b]) => b) };
}

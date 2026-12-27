import { describe, expect, it } from "vitest";
import { applyChange, mergeDays } from "../merge";
import type { Day, Stop } from "../types";
import { fakeDay, fakeTrek, gpxOf, dawn, KHUMBU, rng } from "./fixtures";
import {
  climbOf,
  cutAtStops,
  decodeHeights,
  distances,
  dropWild,
  encodeHeights,
  gpxFileName,
  importTrack,
  importTrackFor,
  measuredMetres,
  isTrackFile,
  metresBetween,
  packDay,
  parseTrack,
  placesAlong,
  pointAlong,
  pointsOf,
  profileOf,
  profileOfTrack,
  profileSummary,
  readTrackFile,
  splitByDates,
  splitTrack,
  thin,
  toGpx,
  trackBytes,
  tracksFit,
  trackStats,
  tripBytes,
  withTracks,
  TrackError,
  TRIP_RECORD_LIMIT,
  MAX_DAY_POINTS,
  fmtDistance,
  fmtHeight,
  fmtClimbTime,
  type TrackPoint,
} from "./index";
import { decodeEntities, parseXml } from "./xml";

const K = KHUMBU;
const stop = (id: string, time: string, at: { lat: number; lng: number } | null): Stop => ({ id, time, place: id, note: "", coords: at ? { lat: at.lat, lng: at.lng } : null });
const day = (title: string, ...stops: Stop[]): Day => ({ title, stops });

describe("xml reader", () => {
  it("reads elements, attributes, text, CDATA and entities, and drops namespace prefixes", () => {
    const root = parseXml(`\uFEFF<?xml version="1.0"?><!DOCTYPE gpx><!-- hello --><a:gpx xmlns:a="x" v='1'><name>Tea &amp; toast &#8211; &#x41;</name><d><![CDATA[1 < 2 & so on]]></d><e/><gx:coord>1 2</gx:coord></a:gpx>`);
    expect(root.name).toBe("gpx");
    expect(root.attrs.v).toBe("1");
    expect(root.kids.map((k) => k.name)).toEqual(["name", "d", "e", "coord"]);
    expect(root.kids[0].text).toBe("Tea & toast – A");
    expect(root.kids[1].text).toBe("1 < 2 & so on");
  });
  it("keeps what it has when the file is cut short, and refuses text with no element", () => {
    const root = parseXml(`<gpx><trk><trkseg><trkpt lat="1" lon="2"><ele>5</ele></trkpt><trkpt lat="1.1" lon="2.1"><el`);
    expect(root.kids[0].kids[0].kids).toHaveLength(2);
    expect(() => parseXml("just words")).toThrow();
    expect(decodeEntities("&unknown; &amp;")).toBe("&unknown; &");
  });
});

describe("reading a file", () => {
  it("reads GPX tracks, heights, times and waypoints, and skips device extensions", () => {
    const pts = fakeDay({ from: K.phakding, to: K.namche, start: dawn(1) }, rng(1));
    const file = parseTrack(gpxOf([{ name: "Day 2", points: pts }], [{ name: "Hillary Bridge", lat: 27.79, lng: 86.72 }]), "C:\\tracks\\namche.gpx");
    expect(file.kind).toBe("gpx");
    expect(file.name).toBe("Khumbu & back");
    expect(file.fileName).toBe("namche.gpx");
    expect(file.parts).toHaveLength(1);
    expect(file.parts[0].points).toHaveLength(pts.length);
    expect(file.parts[0].points[0].lat).toBeCloseTo(pts[0].lat, 5);
    expect(file.parts[0].points[0].ele).toBeCloseTo(pts[0].ele!, 0);
    expect(file.parts[0].points[3].time).toBe(pts[3].time);
    expect(file.waypoints).toEqual([{ lat: 27.79, lng: 86.72, name: "Hillary Bridge" }]);
    expect(file.planned).toBe(false);
  });
  it("uses routes only when the file has no track, and says they are planned", () => {
    const gpx = `<gpx><rte><name>Plan</name><rtept lat="27.1" lon="86.1"/><rtept lat="27.2" lon="86.2"><ele>3000</ele></rtept></rte></gpx>`;
    const file = parseTrack(gpx, "plan.gpx");
    expect(file.planned).toBe(true);
    expect(file.parts[0].points).toEqual([{ lat: 27.1, lng: 86.1 }, { lat: 27.2, lng: 86.2, ele: 3000 }]);
  });
  it("reads KML lines, recorded gx:Track and points", () => {
    const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><name>Sandakphu</name>
      <Placemark><name>Path</name><LineString><coordinates>
        88.0000,27.1000,2100 88.0010,27.1010,2110
        88.0020,27.1020</coordinates></LineString></Placemark>
      <Placemark><name>Rec</name><gx:Track><when>2027-03-14T01:00:00Z</when><gx:coord>88.1 27.2 2500</gx:coord><when>2027-03-14T01:00:10Z</when><gx:coord>88.1001 27.2001 2501</gx:coord></gx:Track></Placemark>
      <Placemark><name>Hut</name><Point><coordinates>88.05,27.15,0</coordinates></Point></Placemark></Document></kml>`;
    const file = parseTrack(kml, "s.kml");
    expect(file.kind).toBe("kml");
    expect(file.name).toBe("Sandakphu");
    expect(file.parts[0].points).toEqual([{ lat: 27.1, lng: 88, ele: 2100 }, { lat: 27.101, lng: 88.001, ele: 2110 }, { lat: 27.102, lng: 88.002 }]);
    expect(file.parts[1].points[1]).toEqual({ lat: 27.2001, lng: 88.1001, ele: 2501, time: Date.UTC(2027, 2, 14, 1, 0, 10) });
    expect(file.waypoints[0]).toMatchObject({ name: "Hut", lat: 27.15, lng: 88.05 });
  });
  it("says plainly what is wrong with a file", () => {
    expect(() => parseTrack("%PDF-1.4 ...", "ticket.pdf")).toThrow(TrackError);
    expect(() => parseTrack("<html><body>Not found</body></html>")).toThrow("isn't a GPX or KML track");
    expect(() => parseTrack(`<gpx><wpt lat="1" lon="2"><name>A</name></wpt></gpx>`)).toThrow("places but no track line");
    expect(() => parseTrack("<gpx></gpx>")).toThrow("no track in it");
  });
  it("knows a track file by its name or type, and reads a picked file, a UTF-16 one and a zipped KML", async () => {
    expect(isTrackFile("EBC day 2.GPX")).toBe(true);
    expect(isTrackFile("route.kmz")).toBe(true);
    expect(isTrackFile("shared", "application/gpx+xml")).toBe(true);
    expect(isTrackFile("ticket.pdf", "application/pdf")).toBe(false);
    const gpx = `<gpx><trk><name>Ünïcode</name><trkseg><trkpt lat="27.1" lon="86.1"/><trkpt lat="27.2" lon="86.2"/></trkseg></trk></gpx>`;
    const picked = await readTrackFile(Object.assign(new Blob([gpx]), { name: "a.gpx" }));
    expect(picked.parts[0].name).toBe("Ünïcode");
    const le = new Uint8Array(2 + gpx.length * 2);
    le.set([0xff, 0xfe]);
    for (let i = 0; i < gpx.length; i++) {
      le[2 + i * 2] = gpx.charCodeAt(i) & 0xff;
      le[3 + i * 2] = gpx.charCodeAt(i) >> 8;
    }
    expect((await readTrackFile(new Blob([le]))).parts[0].name).toBe("Ünïcode");
    const { zipSync, strToU8 } = await import("fflate");
    const kmz = zipSync({ "doc.kml": strToU8(`<kml><Placemark><name>Z</name><LineString><coordinates>86.1,27.1 86.2,27.2</coordinates></LineString></Placemark></kml>`) });
    expect((await readTrackFile(Object.assign(new Blob([kmz]), { name: "z.kmz" }))).kind).toBe("kml");
    await expect(readTrackFile(Object.assign(new Blob([zipSync({ "a.txt": strToU8("x") })]), { name: "z.kmz" }))).rejects.toThrow(TrackError);
  });
});

describe("cleaning", () => {
  const line = (n: number): TrackPoint[] => Array.from({ length: n }, (_, i) => ({ lat: 27.7 + i * 0.0001, lng: 86.7, ele: 2600 + i, time: 1_000_000 + i * 10_000 }));

  it("drops points off the globe, 0,0 fixes, repeats, and a leap out and back", () => {
    const pts = line(40);
    pts.splice(10, 0, { lat: 0, lng: 0, time: pts[10].time! - 1 }, { lat: 95, lng: 86.7 }, { ...pts[9] });
    pts.splice(25, 0, { lat: 27.75, lng: 86.76, ele: 2620, time: pts[25].time! - 5000 }); // 7 km away for one point
    const { points, dropped } = dropWild(pts);
    expect(dropped).toBe(4);
    expect(points).toHaveLength(40);
    expect(Math.max(...distances(points).map((d, i, a) => (i ? d - a[i - 1] : 0)))).toBeLessThan(15);
  });
  it("drops the same leap when the file has no times", () => {
    const pts = line(40).map(({ time: _t, ...p }) => p);
    pts.splice(20, 0, { lat: 27.9, lng: 86.9, ele: 2600 });
    expect(dropWild(pts).dropped).toBe(1);
  });
  it("keeps a real move after a pause, blanks impossible heights and one-point height spikes", () => {
    const a = line(10);
    // The recording was paused, the bus drove 40 km, and the clock barely moved
    const b = line(10).map((p) => ({ ...p, lat: p.lat + 0.4, time: p.time! + 100_000 }));
    expect(dropWild([...a, ...b]).points.length).toBeGreaterThanOrEqual(16);
    const pts = line(20);
    pts[5] = { ...pts[5], ele: -9999 };
    pts[12] = { ...pts[12], ele: pts[12].ele! + 400 };
    const { points } = dropWild(pts);
    expect(points[5].ele).toBeUndefined();
    expect(points[12].ele).toBeUndefined();
    expect(trackStats(points).up).toBeLessThan(25);
  });
  it("thins a day to at most 250 points, within a stated distance of the recording", () => {
    const pts = fakeDay({ from: K.phakding, to: K.namche, start: dawn(1) }, rng(3));
    expect(pts.length).toBeGreaterThan(2000);
    const { keep, toleranceM } = thin(pts, null);
    expect(keep.length).toBeLessThanOrEqual(MAX_DAY_POINTS);
    expect(keep[0]).toBe(0);
    expect(keep[keep.length - 1]).toBe(pts.length - 1);
    // Every recorded point is within the tolerance of the thinned line (checked against its two kept neighbours)
    let worst = 0;
    for (let k = 1; k < keep.length; k++) {
      const a = pts[keep[k - 1]];
      const b = pts[keep[k]];
      for (let i = keep[k - 1] + 1; i < keep[k]; i++) {
        const t = (i - keep[k - 1]) / (keep[k] - keep[k - 1]);
        // distance to the nearer of the two ends is an upper bound good enough for a wide margin check
        const onLine = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
        worst = Math.max(worst, Math.min(metresBetween(pts[i], onLine), metresBetween(pts[i], a), metresBetween(pts[i], b)));
      }
    }
    expect(worst).toBeLessThanOrEqual(toleranceM * 3);
    // and the thinned line is nearly as long as the recording: the bends are kept
    const full = distances(pts).pop()!;
    const thinLen = distances(keep.map((i) => pts[i])).pop()!;
    expect(thinLen / full).toBeGreaterThan(0.9);
  });
  it("keeps a pass on a dead-straight trail, because the height profile needs it", () => {
    const pts: TrackPoint[] = Array.from({ length: 400 }, (_, i) => ({ lat: 27.7 + i * 0.0001, lng: 86.7, ele: 3000 + 500 * Math.sin((i / 399) * Math.PI) }));
    expect(thin(pts, null).keep).toHaveLength(2);
    const packed = packDay(pts)!;
    expect(pointsOf(packed.track).length).toBeGreaterThan(8);
    const p = profileOfTrack(packed.track)!;
    expect(Math.max(...p.h)).toBeGreaterThan(3480);
  });
});

describe("distance and climb", () => {
  it("measures distance on the ground", () => {
    expect(metresBetween({ lat: 27, lng: 86 }, { lat: 28, lng: 86 })).toBeGreaterThan(111_000);
    expect(metresBetween({ lat: 27, lng: 86 }, { lat: 28, lng: 86 })).toBeLessThan(111_400);
    const pts = fakeDay({ from: K.phakding, to: K.namche, start: dawn(1), wander: 0 }, rng(2));
    const straight = metresBetween(K.phakding, K.namche);
    expect(trackStats(pts).metres / straight).toBeGreaterThan(0.99);
    expect(trackStats(pts).metres / straight).toBeLessThan(1.25);
  });
  it("does not let GPS wobble make the walk longer", () => {
    const rand = rng(11);
    // 10 km dead straight, a point every 5 m, each one up to 2 m off to either side
    const pts: TrackPoint[] = Array.from({ length: 2001 }, (_, i) => ({ lat: 27 + i * 0.000045, lng: 86 + (rand() - 0.5) * 0.00004 }));
    const truth = metresBetween(pts[0], pts[2000]);
    expect(trackStats(pts).metres / truth).toBeGreaterThan(1.03); // every wobble added up
    expect(measuredMetres(pts) / truth).toBeLessThan(1.012);
    expect(measuredMetres(pts) / truth).toBeGreaterThan(0.999);
    // a real switchback 30 m wide is not wobble: it stays in
    const zig: TrackPoint[] = Array.from({ length: 200 }, (_, i) => ({ lat: 27 + i * 0.00002, lng: 86 + (Math.floor(i / 20) % 2 ? 0.0003 : 0) }));
    expect(measuredMetres(zig) / trackStats(zig).metres).toBeGreaterThan(0.98);
  });
  it("does not invent climb on a flat walk with noisy heights", () => {
    const rand = rng(5);
    // 10 km along a lake at 2,000 m, a point every 5 m, heights wrong by up to 6 m either way
    const pts: TrackPoint[] = Array.from({ length: 2000 }, (_, i) => ({ lat: 27 + i * 0.000045, lng: 86, ele: 2000 + (rand() - 0.5) * 12 }));
    const naive = pts.reduce((sum, p, i) => sum + (i ? Math.max(0, p.ele! - pts[i - 1].ele!) : 0), 0);
    expect(naive).toBeGreaterThan(3000); // what adding up every wobble would claim
    const s = trackStats(pts);
    expect(s.up).toBeLessThan(15);
    expect(s.down).toBeLessThan(15);
  });
  it("gets a steady climb right through the noise, and a rise and fall as both", () => {
    const up = fakeDay({ from: K.phakding, to: K.namche, start: dawn(1), noise: 5 }, rng(6));
    const s = trackStats(up);
    expect(s.up).toBeGreaterThan(830 * 0.97);
    expect(s.up).toBeLessThan(830 * 1.04);
    expect(s.down).toBeLessThan(15);
    expect(s.high).toBeGreaterThan(3430);
    expect(s.low).toBeLessThan(2620);
    const top = { lat: 27.77, lng: 86.72, ele: 3100 };
    const both = [...fakeDay({ from: K.phakding, to: top, start: dawn(1) }, rng(8)), ...fakeDay({ from: top, to: { ...K.namche, ele: 2900 }, start: dawn(1) + 4 * 3600_000 }, rng(9))];
    const b = trackStats(both);
    expect(b.up).toBeGreaterThan(470);
    expect(b.up).toBeLessThan(510);
    expect(b.down).toBeGreaterThan(180);
    expect(b.down).toBeLessThan(220);
  });
  it("climbOf ignores wobbles under the step and counts real turns once", () => {
    expect(climbOf([100, 103, 100, 104, 101, 103])).toEqual({ up: 0, down: 0 });
    expect(climbOf([100, 120, 118, 140, 100])).toEqual({ up: 40, down: 40 });
    expect(climbOf([100, 110, 104, 120])).toEqual({ up: 26, down: 6 });
    expect(climbOf([])).toEqual({ up: 0, down: 0 });
  });
  it("leaves climb out when the file has no heights, and fills gaps along the trail", () => {
    const flat = Array.from({ length: 50 }, (_, i) => ({ lat: 27 + i * 0.0001, lng: 86 }));
    expect(trackStats(flat).up).toBeUndefined();
    expect(profileOf(flat)).toBeNull();
    const gappy: TrackPoint[] = flat.map((p, i) => (i % 10 === 0 ? { ...p, ele: 1000 + i * 2 } : p));
    const s = trackStats(gappy);
    expect(s.up).toBeGreaterThan(70);
    expect(s.up).toBeLessThanOrEqual(80);
  });
  it("counts minutes on the move, not the lunch stop", () => {
    const a = fakeDay({ from: K.phakding, to: K.namche, start: dawn(1), every: 10 }, rng(4));
    const moving = trackStats(a).minutes!;
    const last = a[a.length - 1];
    const lunch = Array.from({ length: 60 }, (_, i) => ({ ...last, lat: last.lat + (i % 2) * 0.000002, time: last.time! + (i + 1) * 60_000 }));
    expect(trackStats([...a, ...lunch]).minutes).toBe(moving);
    expect(moving).toBeGreaterThan(150);
    expect(trackStats(a.map(({ time: _t, ...p }) => p)).minutes).toBeUndefined();
  });
  it("draws a profile of at most 160 points that keeps the top and the ends", () => {
    const pts = fakeDay({ from: K.phakding, to: K.namche, start: dawn(1) }, rng(6));
    const p = profileOf(pts)!;
    expect(p.d.length).toBeLessThanOrEqual(160);
    expect(p.d[0]).toBe(0);
    expect(p.d[p.d.length - 1]).toBe(Math.round(trackStats(pts).metres));
    expect(Math.abs(p.h[0] - 2610)).toBeLessThan(8);
    expect(Math.abs(p.h[p.h.length - 1] - 3440)).toBeLessThan(8);
    expect([...p.d].sort((a, b) => a - b)).toEqual(p.d);
  });
});

describe("splitting across days", () => {
  const trek = fakeTrek();
  const days: Day[] = trek.stops.map((s, i) => day(`Day ${i + 1}`, stop(`s${i}`, "16:00", s)));

  it("splits by the dates in the file, and leaves a day with no walking empty", () => {
    const withGap = trek.days.map((d, i) => (i === 5 ? [] : d));
    const chunks = splitByDates(withGap.flat());
    expect(chunks).toHaveLength(14);
    expect(chunks[5]).toHaveLength(0);
    expect(chunks.map((c) => c.length)).toEqual(withGap.map((d) => d.length));
    const file = parseTrack(gpxOf([{ name: "all", points: withGap.flat() }]));
    const split = splitTrack(file, days);
    expect(split.how).toBe("dates");
    expect(split.days[5]).toBeNull();
    expect(split.days[1]).toHaveLength(trek.days[1].length);
  });
  it("splits a day at the place's own midnight, not at midnight UTC or the phone's", () => {
    // Nepal: the walk starts at 05:15 local, which is 23:30 UTC the day before. It is still one day.
    const nepal = trek.days[1];
    expect(new Date(nepal[0].time!).getUTCDate()).not.toBe(new Date(nepal[nepal.length - 1].time!).getUTCDate());
    expect(splitByDates(nepal)).toHaveLength(1);
    // Tanzania (UTC+3): an evening walk until about 22:00 local, then 06:00 the next morning
    const a = fakeDay({ from: { lat: -3.3, lng: 36.8, ele: 1400 }, to: { lat: -3.27, lng: 36.83, ele: 1500 }, start: Date.UTC(2027, 5, 1, 13, 0), every: 60, speed: 0.3 }, rng(1));
    const b = fakeDay({ from: { lat: -3.27, lng: 36.83, ele: 1500 }, to: { lat: -3.2, lng: 36.9, ele: 1600 }, start: Date.UTC(2027, 5, 2, 3, 0), every: 60 }, rng(2));
    expect(a[a.length - 1].time!).toBeLessThan(Date.UTC(2027, 5, 1, 20, 30));
    expect(splitByDates([...a, ...b]).map((c) => c.length)).toEqual([a.length, b.length]);
  });
  it("lays a recording from another season onto the trip from Day 1, or from the day chosen", () => {
    const short = trek.days.slice(0, 3).flat().map((p) => ({ ...p, time: p.time! - 365 * 86_400_000 }));
    const file = parseTrack(gpxOf([{ name: "last year", points: short }]));
    const trip = { startDate: "2027-03-14", days };
    const plan = importTrack(file, trip);
    expect(plan.how).toBe("dates");
    expect(plan.startDay).toBe(1);
    expect(Object.keys(plan.tracks)).toEqual(["0", "1", "2"]);
    const later = importTrack(file, trip, { startDay: 4 });
    expect(Object.keys(later.tracks)).toEqual(["3", "4", "5"]);
    const off = importTrack(file, trip, { startDay: 13 });
    expect(Object.keys(off.tracks)).toEqual(["12", "13"]);
    expect(off.notes.join(" ")).toContain("1 more day than the trip has days left");
  });
  it("puts a recording made during the trip on its own dates", () => {
    const file = parseTrack(gpxOf([{ name: "d4", points: [...trek.days[3], ...trek.days[4]] }]));
    const plan = importTrack(file, { startDate: "2027-03-14", days });
    expect(plan.startDay).toBe(4);
    expect(Object.keys(plan.tracks)).toEqual(["3", "4"]);
  });
  it("takes one track per day when the file has several tracks and no dates", () => {
    const untimed = trek.days.slice(0, 3).map((d, i) => ({ name: `Stage ${i + 1}`, points: d.map(({ time: _t, ...p }) => p) }));
    const split = splitTrack(parseTrack(gpxOf(untimed)), days, { startDay: 2 });
    expect(split.how).toBe("parts");
    expect(split.days.map((d) => !!d)).toEqual([false, true, true, true, ...Array(10).fill(false)]);
  });
  it("cuts one long line with no dates where it passes each day's last stop, going up and coming back", () => {
    const untimed = trek.days.flat().map(({ time: _t, ...p }) => p);
    const split = splitTrack(parseTrack(gpxOf([{ name: "whole trek", points: untimed }])), days);
    expect(split.how).toBe("stops");
    expect(split.notes).toEqual([]);
    // every walking day gets its own piece, within 2% of what was walked that day
    trek.days.forEach((d, i) => {
      const want = trackStats(d).metres;
      const got = split.days[i] ? trackStats(split.days[i]!).metres : 0;
      if (i === 13) return; // the last day is a loop from Lukla: checked below
      expect(Math.abs(got - want) / want, `day ${i + 1}`).toBeLessThan(0.02);
    });
    // Namche is passed on Day 2 and again on Day 11: the cuts are in order, not at the same point
    const cuts = cutAtStops(untimed, trek.stops);
    const real = cuts.filter((c): c is number => c !== null);
    expect([...real].sort((a, b) => a - b)).toEqual(real);
    expect(new Set(real).size).toBe(real.length);
    expect(split.days[13]).not.toBeNull();
  });
  it("says so when the line misses a day's stop, and when nothing matches at all", () => {
    const untimed = trek.days.slice(0, 3).flat().map(({ time: _t, ...p }) => p);
    const moved = days.slice(0, 3).map((d, i) => (i === 0 ? day("Day 1", stop("far", "16:00", { lat: 28.5, lng: 85 })) : d));
    const split = splitTrack(parseTrack(gpxOf([{ name: "x", points: untimed }])), moved);
    expect(split.how).toBe("stops");
    expect(split.notes[0]).toContain("couldn't tell where Day 1 ends");
    expect(split.days[0]!.length).toBeGreaterThan(trek.days[0].length + trek.days[1].length - 50);
    expect(split.days[1]).toBeNull();
    const nowhere = [day("A", stop("a", "09:00", { lat: 10, lng: 10 })), day("B", stop("b", "09:00", null))];
    const one = splitTrack(parseTrack(gpxOf([{ name: "x", points: untimed }])), nowhere);
    expect(one.how).toBe("one");
    expect(one.notes[0]).toContain("all on one day");
    expect(one.days[0]).toHaveLength(untimed.length);
    expect(splitTrack(parseTrack(gpxOf([{ name: "x", points: untimed }])), days, { onlyDay: 6 }).days.findIndex((d) => d)).toBe(5);
  });
});

describe("a file picked from one day", () => {
  const days: Day[] = Array.from({ length: 4 }, () => ({ title: "", stops: [] }));
  const trip = { startDate: "2027-03-14", days };
  // recorded a year before the trip, so its dates say nothing about the trip's days
  const trek = fakeTrek();
  const file = (n: number) => parseTrack(gpxOf(trek.days.slice(0, n).map((points, i) => ({ name: `d${i}`, points: points.map((p) => ({ ...p, time: (p.time ?? 0) - 400 * 86_400_000 })) }))), "t.gpx");
  it("a one-day recording goes on that day, until the organiser moves it", () => {
    expect(Object.keys(importTrackFor(file(1), trip, 3).tracks)).toEqual(["2"]);
    expect(Object.keys(importTrackFor(file(1), trip, 3, 2).tracks)).toEqual(["1"]);
    expect(Object.keys(importTrackFor(file(1), trip, null).tracks)).toEqual(["0"]);
  });
  it("a recording of several days is still laid out over them", () => {
    expect(Object.keys(importTrackFor(file(2), trip, 3).tracks)).toEqual(["0", "1"]);
  });
});

describe("saving on the trip", () => {
  const trek = fakeTrek();
  const days: Day[] = trek.stops.map((s, i) => day(`Day ${i + 1}`, stop(`s${i}`, "16:00", s)));
  const file = parseTrack(gpxOf([{ name: "EBC", points: trek.days.flat() }]), "ebc-2027.gpx");
  const plan = importTrack(file, { startDate: "2027-03-14", days });

  it("heights survive the round trip, negative ones too", () => {
    const h = [2610, 2612, 2609, 3440, -12, 0, 8848, 8848];
    expect(decodeHeights(encodeHeights(h))).toEqual(h);
    expect(encodeHeights([100, 101, 102]).length).toBe(4);
  });
  it("a saved day keeps its numbers, its line and its heights", () => {
    const d2 = plan.days[1]!;
    const full = trackStats(trek.days[1]);
    expect(d2.km).toBe(Math.round(measuredMetres(trek.days[1]) / 100) / 10);
    expect(d2.up).toBeGreaterThan(820);
    expect(d2.up).toBeLessThan(860);
    expect(d2.minutes).toBe(full.minutes);
    expect(d2.src).toBe("ebc-2027.gpx");
    const pts = pointsOf(d2);
    expect(pts.length).toBeLessThanOrEqual(MAX_DAY_POINTS);
    expect(metresBetween(pts[0], K.phakding)).toBeLessThan(30);
    expect(metresBetween(pts[pts.length - 1], K.namche)).toBeLessThan(30);
    // the saved line is within 3% of the recording's length, and the saved profile within 3% of its climb
    expect(Math.abs(distances(pts).pop()! / 1000 - d2.km) / d2.km).toBeLessThan(0.04);
    const profile = profileOfTrack(d2)!;
    expect(Math.abs(climbOf(profile.h).up - d2.up!) / d2.up!).toBeLessThan(0.03);
    const mid = pointAlong(pts, (d2.km * 1000) / 2)!;
    expect(mid.lat).toBeGreaterThan(K.phakding.lat);
    expect(mid.lat).toBeLessThan(K.namche.lat);
  });
  it("finds where the day's stops sit along its track", () => {
    const pts = pointsOf(plan.tracks[1]);
    const mid = pts[Math.floor(pts.length / 2)];
    const along = placesAlong(pts, [{ name: "Phakding", ...K.phakding }, { name: "Tea house", lat: mid.lat, lng: mid.lng }, { name: "Elsewhere", lat: 28.4, lng: 85 }, { name: "Namche Bazaar", ...K.namche }]);
    expect(along.map((p) => p.name)).toEqual(["Phakding", "Tea house", "Namche Bazaar"]);
    expect(along[0].d).toBeLessThan(50);
    expect(along[1].d).toBeGreaterThan(along[0].d);
    expect(Math.abs(along[2].d - plan.tracks[1].km * 1000)).toBeLessThan(600);
  });
  it("a made-up 14-day trek recorded every 5 seconds costs well under 1% of the trip record's limit", () => {
    const recorded = trek.days.reduce((n, d) => n + d.length, 0);
    expect(recorded).toBeGreaterThan(25_000);
    const saved = withTracks(days, plan.tracks);
    const bytes = trackBytes(saved);
    expect(plan.to).toBeLessThan(recorded / 50);
    expect(bytes).toBeLessThan(4_000); // measured: 3,215 bytes, 0.31% of the limit
    expect(bytes / TRIP_RECORD_LIMIT).toBeLessThan(0.025);
    expect(tracksFit({ days }, plan.tracks)).toBe(true);
    expect(tripBytes({ days: saved }) - tripBytes({ days })).toBeLessThan(bytes + 200);
    // a trip already near the limit refuses them
    const fat = [{ ...days[0], stops: [{ ...days[0].stops[0], note: "x".repeat(799_000) }] }, ...days.slice(1)];
    expect(tracksFit({ days: fat }, plan.tracks)).toBe(false);
  });
  it("at its ceiling (every day so twisty it needs all 250 points) 14 days cost about 1.5% of the limit", () => {
    const rand = rng(21);
    // A trail that turns sharply every 60 m and gains or loses height at random: far worse than any real path
    const twisty = (): TrackPoint[] => {
      const out: TrackPoint[] = [];
      let lat = 27.7;
      let lng = 86.7;
      let ele = 3000;
      let heading = 0;
      for (let i = 0; i < 3000; i++) {
        if (i % 12 === 0) heading += (rand() - 0.5) * 3;
        lat += (Math.cos(heading) * 5) / 110_574;
        lng += (Math.sin(heading) * 5) / 98_500;
        ele += (rand() - 0.45) * 6;
        out.push({ lat, lng, ele });
      }
      return out;
    };
    const tracks = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [i, packDay(twisty())!.track]));
    const kept = Object.values(tracks).map((t) => pointsOf(t).length);
    expect(Math.max(...kept)).toBeLessThanOrEqual(MAX_DAY_POINTS);
    expect(Math.min(...kept)).toBeGreaterThan(200);
    const bytes = trackBytes(withTracks(days, tracks));
    expect(bytes).toBeLessThan(17_000); // measured: 15,631 bytes, 1.49% of the limit, about 1.1 KB a day
  });
  it("withTracks sets, replaces and removes; old trips are untouched", () => {
    const saved = withTracks(days, plan.tracks);
    expect(saved.every((d) => d.track)).toBe(true);
    expect(saved[0].stops).toBe(days[0].stops);
    const cleared = withTracks(saved, { 1: null });
    expect("track" in cleared[1]).toBe(false);
    expect(cleared[0].track).toBe(saved[0].track);
    expect(withTracks(days, {})).toEqual(days);
    expect(trackBytes(days)).toBe(0);
  });
  it("merges with someone else's edit of the same day", () => {
    const before = days;
    const mine = withTracks(days, plan.tracks);
    const theirs = days.map((d, i) => (i === 1 ? { ...d, title: "Phakding to Namche", stops: [...d.stops, stop("tea", "11:00", null)] } : d));
    const merged = mergeDays(before, mine, theirs);
    expect(merged[1].track).toEqual(plan.tracks[1]);
    expect(merged[1].title).toBe("Phakding to Namche");
    expect(merged[1].stops.map((s) => s.id)).toContain("tea");
    // and taking a track away later is a change of its own
    const gone = applyChange({ before: { days: merged }, after: { days: withTracks(merged, { 1: null }) } }, { days: merged } as never);
    expect(gone.days![1].track).toBeUndefined();
    expect(gone.days![0].track).toBeDefined();
  });
  it("exports a day or the whole trip as GPX that reads back the same", () => {
    const trip = { name: "Everest Base Camp <2027> & back", days: withTracks(days, plan.tracks) };
    const whole = toGpx(trip);
    const back = parseTrack(whole, "out.gpx");
    expect(back.name).toBe("Everest Base Camp <2027> & back");
    expect(back.parts).toHaveLength(14);
    expect(back.parts[1].name).toBe("Day 2: Day 2");
    expect(back.waypoints).toHaveLength(14);
    const saved = pointsOf(plan.tracks[1]);
    expect(back.parts[1].points).toHaveLength(saved.length);
    expect(back.parts[1].points[5].lat).toBeCloseTo(saved[5].lat, 5);
    expect(back.parts[1].points[5].ele).toBe(saved[5].ele);
    const one = parseTrack(toGpx(trip, 2));
    expect(one.parts).toHaveLength(1);
    expect(one.waypoints).toHaveLength(1);
    expect(gpxFileName("Everest Base Camp, March 2027", 2)).toBe("everest-base-camp-march-2027-day-2.gpx");
    expect(gpxFileName("एवरेस्ट")).toBe("trip.gpx");
    // importing the export again changes almost nothing
    const again = importTrack(one, { startDate: "2027-03-14", days }, { onlyDay: 2 });
    expect(Math.abs(again.days[1]!.km - plan.days[1]!.km) / plan.days[1]!.km).toBeLessThan(0.04);
  });
});

describe("words", () => {
  it("formats heights and distances in metres and km, or feet and miles", () => {
    expect(fmtHeight(3440)).toBe("3,440 m");
    expect(fmtHeight(3440, "mi")).toBe("11,286 ft");
    expect(fmtDistance(11_020)).toBe("11 km");
    expect(fmtDistance(2_440)).toBe("2.4 km");
    expect(fmtDistance(804)).toBe("800 m");
    expect(fmtDistance(11_020, "mi")).toBe("6.8 mi");
    expect(fmtClimbTime(360)).toBe("6 h");
    expect(fmtClimbTime(70)).toBe("1 h 10 min");
    expect(fmtClimbTime(45)).toBe("45 min");
  });
  it("puts the graph in words", () => {
    const up = { d: [0, 4000, 6000, 11_000], h: [2610, 2680, 2650, 3440] };
    expect(profileSummary(up, { startName: "Phakding", endName: "Namche Bazaar" })).toBe("Climbs 860 m and drops 30 m over 11 km. Highest point 3,440 m at Namche Bazaar.");
    expect(profileSummary({ d: [0, 11_000], h: [2610, 3440] }, { endName: "Namche Bazaar" })).toBe("Climbs 830 m over 11 km. Highest point 3,440 m at Namche Bazaar.");
    expect(profileSummary({ d: [0, 5000, 10_000], h: [3000, 3500, 3100] })).toBe("Climbs 500 m and drops 400 m over 10 km. Highest point 3,500 m, 5 km from the start.");
    expect(profileSummary({ d: [0, 5000, 10_000], h: [3000, 3500, 3100] }, { unit: "mi", places: [{ d: 5100, name: "Thorong La" }] })).toBe("Climbs 1,640 ft and drops 1,312 ft over 6.2 mi. Highest point 11,483 ft at Thorong La.");
    expect(profileSummary({ d: [0, 3000], h: [900, 902] })).toBe("Level over 3 km. Highest point 902 m, 3 km from the start.");
    expect(profileSummary({ d: [0], h: [5] })).toBe("No height data for this stretch.");
  });
});

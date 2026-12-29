import { describe, expect, it } from "vitest";
import type { Trip } from "../types";
import { drawJourney } from "./draw";
import { journeyOf, placeLabels, projector } from "./model";

const stop = (id: string, place: string, lat: number, lng: number, extra = {}) => ({ id, time: "09:00", place, note: `note ${id} SECRET`, coords: { lat, lng }, ...extra });
const trip = {
  id: "t",
  name: "Golden Triangle",
  code: "SECRETCODE",
  startDate: "2026-12-24",
  theme: "orbit",
  ownerId: "o",
  memberUserIds: ["o", "a"],
  members: [
    { id: "m1", name: "Asha Kulkarni", userId: "o", role: "owner", color: "indigo" },
    { id: "m2", name: "Meera Joshi", userId: "a", role: "member", color: "rose" },
  ],
  agency: { ownerId: "o", name: "Sunrise Tours", phone: "+91 98220 11111" },
  meetingPoints: [{ id: "p", day: 1, name: "Gate 2 SECRET", coords: { lat: 27, lng: 76 }, by: "o", at: 1, photo: { blobKey: "k" } }],
  createdAt: 0,
  updatedAt: 0,
  days: [
    { title: "", stops: [stop("s1", "Delhi", 28.61, 77.2, { legOverride: { km: 270, minutes: 300 } }), stop("s2", "Jaipur", 26.92, 75.8)] },
    { title: "", stops: [stop("s3", "Amber Fort", 26.98, 75.85), stop("s4", "Jaipur", 26.92, 75.8)] },
    { title: "", stops: [stop("s5", "Jaipur", 26.92, 75.8), stop("s6", "Agra", 27.17, 78.04)] },
  ],
} as unknown as Trip;
const j = journeyOf(trip, (s) => s.place, "km")!;

describe("the journey picture", () => {
  it("names the start and where each day ended, once each", () => {
    expect(j.places.map((p) => `${p.day} ${p.name}`)).toEqual(["1 Delhi", "1 Jaipur", "3 Agra"]);
    expect(j).toMatchObject({ title: "Golden Triangle", when: "Dec 24 – Dec 26, 2026 · 3 days", by: "With Sunrise Tours", osm: false });
    expect(j.stats.map((s) => s.label)).toEqual(["distance", "days", "stops"]);
  });

  it("holds no traveller's name, note, code, phone number, time or meeting point, and neither does what is drawn", () => {
    const said: string[] = [];
    const ctx = new Proxy({} as Record<string | symbol, unknown>, { get: (o, k) => (k === "fillText" || k === "strokeText" ? (s: string) => said.push(s) : k === "measureText" ? (s: string) => ({ width: s.length * 16 }) : k in o ? o[k] : () => undefined), set: (o, k, v) => ((o[k] = v), true) });
    drawJourney(ctx as unknown as CanvasRenderingContext2D, j, "sans-serif", { mark: true });
    expect(said).toEqual(expect.arrayContaining(["Golden Triangle", "Delhi", "Agra", "Made with Orbit"]));
    for (const all of [JSON.stringify(j), said.join("\n")]) expect(all).not.toMatch(/SECRET|Asha|Kulkarni|Meera|98220|09:00|9:00|blobKey/);
  });

  it("leaves off the flights there and home, and keeps one in the middle", () => {
    const [a, b, c] = trip.days;
    const flying = { ...trip, days: [{ ...a, stops: [stop("f0", "Hotel in Mumbai", 19.07, 72.88), stop("f1", "Mumbai airport", 19.09, 72.87), { ...a.stops[0], place: "Fly to Delhi" }, a.stops[1]] }, b, { ...c, stops: [...c.stops, stop("f2", "Fly to Mumbai", 19.09, 72.87)] }] } as unknown as Trip;
    const k = journeyOf(flying, (s) => s.place, "km")!;
    expect(k.places.map((p) => p.name)).toEqual(["Fly to Delhi", "Jaipur", "Agra"]);
    expect(k.stats[0]).toEqual(j.stats[0]);
    const middle = { ...trip, days: [a, { ...b, stops: [b.stops[0], stop("s8", "Fly to Ajmer", 26.45, 74.64)] }, c] } as unknown as Trip;
    // The way from last night's place, and the flight
    expect(journeyOf(middle, (s) => s.place, "km")!.days[1].lines.map((l) => l.dashed)).toEqual([false, true]);
  });

  it("marks two hotels of one name in two cities, and keeps to one side of the Pacific", () => {
    const two = { ...trip, days: [{ title: "", stops: [stop("a", "Jaipur Fort", 26.92, 75.8), stop("b", "Hotel", 26.9, 75.8)] }, { title: "", stops: [stop("c", "Taj Mahal", 27.17, 78.04), stop("d", "Hotel", 27.16, 78.05)] }] } as unknown as Trip;
    const k = journeyOf(two, (s) => s.place, "km")!;
    expect(k.places.map((p) => `${p.day} ${p.name}`)).toEqual(["1 Jaipur Fort", "1 Hotel", "2 Hotel"]);
    // The way from last night's hotel is drawn too
    expect(k.days[1].lines[0].line[0]).toEqual({ lat: 26.9, lng: 75.8 });
    const over = journeyOf({ ...trip, days: [{ title: "", stops: [stop("a", "Auckland", -36.85, 174.76), stop("b", "Fly to Honolulu", 21.3, -157.86)] }] } as unknown as Trip, (s) => s.place, "km")!;
    expect(over.places[1].at.lng).toBeCloseTo(202.14, 1);
    expect(Math.max(...over.days[0].lines[0].line.map((c) => c.lng))).toBeLessThan(204);
  });

  it("credits OpenStreetMap when the line follows its roads", () => {
    const routed = { ...trip, days: trip.days.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s, road: { key: "k", line: "", km: 1, minutes: 1 } })) })) } as unknown as Trip;
    expect(journeyOf(routed, (s) => s.place, "km")!.osm).toBe(true);
  });

  it("is not offered for a trip with no way to draw", () => {
    expect(journeyOf({ ...trip, days: [{ title: "", stops: [stop("s1", "Delhi", 28.6, 77.2)] }] } as unknown as Trip, (s) => s.place, "km")).toBeNull();
  });

  it("keeps every point inside the frame, even when all are in one place", () => {
    const box = { x: 100, y: 50, w: 400, h: 300 };
    const pts = j.places.map((p) => p.at);
    for (const p of pts.map(projector(pts, box))) {
      expect(p[0]).toBeGreaterThanOrEqual(99.9);
      expect(p[0]).toBeLessThanOrEqual(500.1);
      expect(p[1]).toBeGreaterThanOrEqual(49.9);
      expect(p[1]).toBeLessThanOrEqual(350.1);
    }
    expect(projector([pts[0], pts[0]], box)(pts[0]).every(Number.isFinite)).toBe(true);
  });

  it("never writes one name over another", () => {
    const dots = Array.from({ length: 12 }, (_, i) => ({ name: `Place ${i}`, x: 300 + (i % 4) * 30, y: 300 + i * 6 }));
    const box = { x: 0, y: 0, w: 1000, h: 1000 };
    const labels = placeLabels(dots, (s) => s.length * 16, 34, box);
    const rect = (l: (typeof labels)[number]) => ({ x: l.align === "left" ? l.x : l.align === "right" ? l.x - l.name.length * 16 : l.x - l.name.length * 8, y: l.y - 20, w: l.name.length * 16, h: 40 });
    const rs = labels.map(rect);
    expect(labels.length).toBeGreaterThan(1);
    rs.forEach((a, i) => rs.slice(i + 1).forEach((b) => expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false)));
  });
});

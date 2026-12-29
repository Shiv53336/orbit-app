import { describe, expect, it } from "vitest";
import type { Photo, Trip } from "../types";
import { soFar } from "../album";
import { buildStory, driveSeconds, videoDays } from "./story";

const trip: Trip = {
  id: "t",
  name: "South India Circuit",
  code: "ORB-X",
  startDate: "2026-12-02",
  theme: "orbit",
  ownerId: "u1",
  memberUserIds: ["u1"],
  members: [
    { id: "m1", name: "Shiv", color: "indigo", userId: "u1", role: "owner" },
    { id: "m2", name: "Priya", color: "rose", userId: null, role: "member" },
  ],
  createdAt: 0,
  updatedAt: 0,
  days: [
    {
      title: "Hyderabad → Srisailam",
      stops: [
        { id: "s2", time: "10:00", place: "Srisailam — Mallikarjuna Jyotirlinga", note: "", coords: { lat: 16.0726, lng: 78.8686 }, legOverride: { km: 75, minutes: 120 } },
        { id: "s1", time: "05:30", place: "Hyderabad", note: "", coords: { lat: 17.385, lng: 78.4867 }, legOverride: { km: 213, minutes: 270 } },
        { id: "s3", time: "16:00", place: "Mahanandi", note: "", coords: { lat: 15.47, lng: 78.62 } },
      ],
    },
    { title: "", stops: [] },
    { title: "", stops: [{ id: "x1", time: "09:00", place: "Tirupati (Alipiri)", note: "", coords: null }] },
  ],
};

const photo = (id: string, stopId: string | null, day: number, hour: number, extra: Partial<Photo> = {}): Photo => ({
  id,
  tripId: "t",
  day,
  stopId,
  uploaderMemberId: "m2",
  takenAt: new Date(2026, 11, 1 + day, hour, 15).getTime(),
  uploadedAt: 0,
  fileName: `${id}.jpg`,
  originalBytes: 1,
  storedBytes: 1,
  width: 10,
  height: 10,
  compressed: true,
  blobKey: `b-${id}`,
  thumbKey: `t-${id}`,
  ...extra,
});

describe("trip video storyboard", () => {
  it("gives longer drives more time", () => {
    expect(driveSeconds(5)).toBe(1.6);
    expect(driveSeconds(213)).toBeCloseTo(4.2);
    expect(driveSeconds(120)).toBeCloseTo(3.3);
    expect(videoDays(trip)).toEqual([1, 3]);
  });

  it("plays one day: title, start, drive → arrive per leg, photos after arriving, end", () => {
    const photos = [photo("p1", "s2", 1, 10), photo("p2", "s2", 1, 11, { favBy: ["u1"], caption: "Darshan" }), photo("p3", "s2", 1, 12), photo("p4", "s2", 1, 13), photo("p5", null, 1, 18), photo("p6", "x1", 3, 9)];
    const s = buildStory(trip, photos, { scope: 1, photos: true, userId: "u1" });
    expect(s.heading).toBe("Day 1");
    expect(s.subtitle).toBe("Hyderabad → Srisailam");
    expect(s.segments.map((x) => x.kind)).toEqual(["title", "arrive", "drive", "arrive", "photos", "drive", "arrive", "photos", "end"]);
    const drives = s.segments.filter((x) => x.kind === "drive");
    expect(drives.map((d) => (d.kind === "drive" ? [d.from, d.to, d.km] : null))).toEqual([
      [0, 1, 213],
      [1, 2, 75],
    ]);
    // segments run back to back
    s.segments.forEach((x, i) => i && expect(x.t0).toBeCloseTo(s.segments[i - 1].t1));
    expect(s.duration).toBeCloseTo(s.segments[s.segments.length - 1].t1);
    // the most loved first, then as they were taken; the photo of no stop is shown with no place
    const [sri, own] = s.days[0].photos;
    expect(sri).toMatchObject({ name: "Srisailam", number: 2 });
    expect(sri.photos.map((p) => p.id)).toEqual(["p2", "p1", "p3"]);
    expect(sri.photos[0]).toMatchObject({ caption: "Darshan", by: { initial: "P", name: "Priya", color: "#EC003F" }, time: "11:15 AM" });
    expect(own).toMatchObject({ name: "", photos: [{ id: "p5" }] });
    expect(s.totals).toMatchObject({ km: 288, minutes: 390, stops: 3, planned: 3, photos: 4, days: 1 });
    expect(s.days[0].at).toEqual([0, 1, 2]);
    expect(s.days[0].legs.map((l) => l?.km ?? null)).toEqual([null, 213, 75]);
  });

  it("whole trip adds a card per day, photo-only stops without pins, and no photos when off", () => {
    const s = buildStory(trip, [photo("p6", "x1", 3, 9)], { scope: "trip", photos: true });
    expect(s.heading).toBe("South India Circuit");
    expect(s.subtitle).toMatch(/2.*4/);
    expect(s.segments.filter((x) => x.kind === "day").map((x) => (x.kind === "day" ? x.day : 0))).toEqual([1, 3]);
    expect(s.segments.slice(-2).map((x) => x.kind)).toEqual(["photos", "end"]);
    const off = buildStory(trip, [photo("p6", "x1", 3, 9)], { scope: "trip", photos: false });
    expect(off.segments.some((x) => x.kind === "photos")).toBe(false);
  });

  it("squeezes long trips to the time limit", () => {
    const many = [...Array(9)].flatMap((_, i) => [photo(`a${i}`, "s1", 1, 6), photo(`b${i}`, "s2", 1, 10), photo(`c${i}`, "s3", 1, 17)]);
    const free = buildStory(trip, many, { scope: 1, photos: true, maxSeconds: 999 });
    const capped = buildStory(trip, many, { scope: 1, photos: true, maxSeconds: 20 });
    expect(free.duration).toBeGreaterThan(20);
    expect(capped.duration).toBeLessThan(free.duration);
    expect(capped.duration).toBeLessThanOrEqual(20.5);
  });

  const stop = (id: string, time: string, place: string, lat?: number, lng?: number, more: object = {}) => ({ id, time, place, note: "", coords: lat === undefined ? null : { lat, lng: lng! }, ...more });
  const only = (...stops: ReturnType<typeof stop>[]): Trip => ({ ...trip, days: [{ title: "Day 1 Highlights", stops }] });

  it("VID-1: flies, and its km stay with the plane", () => {
    const s = buildStory(only(stop("a", "06:00", "Pune Airport", 18.58, 73.92), stop("b", "12:00", "Fly to Dubai", 25.25, 55.36), stop("c", "13:30", "Dubai Mall", 25.197, 55.279)), [], { scope: 1, photos: true });
    expect(s.days[0].legs.map((l) => l?.mode)).toEqual([undefined, "flight", "drive"]);
    expect(s.days[0].line.length).toBeGreaterThan(20); // a bow, not a straight road over the sea
    expect(s.totals.estimated).toBe(true);
    expect(s.totals.minutes).toBe(0); // how long a flight takes isn't known
  });

  it("VID-2: counts the stops it shows, not those with no pin", () => {
    const s = buildStory(only(stop("a", "06:00", "Pune", 18.5, 73.8), stop("b", "08:00", "Tea"), stop("c", "09:00", "Lonavala", 18.75, 73.4), stop("d", "10:00", "Bhushi Dam")), [photo("p", "d", 1, 10)], { scope: 1, photos: true });
    expect(s.totals).toMatchObject({ stops: 3, planned: 4 });
  });

  it("VID-4, 8: a photo of an unticked stop keeps its own place, and today counts though nothing is ticked", () => {
    const t = { ...trip, days: trip.days.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s, done: s.id === "s1" })) })) };
    const photos = [photo("p1", "s2", 1, 10), photo("p6", "x1", 3, 9)];
    const part = soFar(t, new Date(2026, 11, 4, 12), photos)!;
    const s = buildStory(part, photos, { scope: "trip", photos: true, plan: t });
    expect(s.days.map((d) => d.n)).toEqual([1, 3]);
    expect(s.days[0].photos).toMatchObject([{ name: "Srisailam", number: 0 }]);
    expect(s.days[1].photos).toMatchObject([{ name: "Tirupati" }]);
    expect(s.totals.days).toBe(3); // VID-29: the empty day in between counts
  });

  it("VID-16, 30: no title nobody wrote, and the album's own short names", () => {
    const s = buildStory(only(stop("a", "06:00", "Leave Hyderabad", 17.4, 78.5), stop("b", "08:00", "Mannanur checkpost", 16.4, 78.7)), [], { scope: 1, photos: true });
    expect(s.days[0].title).toBe("Hyderabad → Mannanur");
    expect(s.days[0].stops.map((x) => x.name)).toEqual(["Hyderabad", "Mannanur"]);
  });

  it("VID-17: the counter ends on the day's own km when a pin is in the wrong town", () => {
    const s = buildStory(only(stop("a", "09:00", "Fort", 18.5, 73.8), stop("b", "09:30", "Cafe", 22.5, 88.3), stop("c", "10:00", "Museum", 18.52, 73.82)), [], { scope: 1, photos: true });
    expect(s.days[0].legs.reduce((a, l) => a + (l?.km ?? 0), 0)).toBeCloseTo(s.days[0].km);
    expect(s.days[0].km).toBeLessThan(10);
  });

  it("VID-18: nine days of eight stops with photos fit in 75 seconds, every day in it", () => {
    const days = [...Array(9)].map((_, d) => ({ title: "", stops: [...Array(8)].map((_, i) => stop(`d${d}s${i}`, `${String(7 + i).padStart(2, "0")}:00`, `Place ${d} ${i}`, 17 + d * 0.4 + i * 0.05, 78 + i * 0.06)) }));
    const t = { ...trip, days } as Trip;
    const photos = days.flatMap((d, n) => d.stops.flatMap((s, i) => [0, 1, 2].map((k) => photo(`${s.id}${k}`, s.id, n + 1, 7 + i))));
    const s = buildStory(t, photos, { scope: "trip", photos: true });
    expect(s.duration).toBeLessThanOrEqual(75.1);
    expect(s.duration).toBeGreaterThan(40);
    expect(new Set(s.segments.flatMap((x) => (x.kind === "photos" ? [x.day] : []))).size).toBe(9);
    expect(s.totals.stops).toBe(72);
    const long = buildStory({ ...t, days: [...Array(30)].map((_, i) => days[i % 9]) }, [], { scope: "trip", photos: true });
    expect(long.duration).toBeLessThan(90);
  });

  it("VID-27: first names only", () => {
    const s = buildStory({ ...trip, members: [{ ...trip.members[0] }, { ...trip.members[1], name: "Meena Rao" }] }, [photo("p1", "s2", 1, 10)], { scope: 1, photos: true });
    expect(s.days[0].photos[0].photos[0].by?.name).toBe("Meena");
  });
});

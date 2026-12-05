import { describe, expect, it } from "vitest";
import type { Photo, Trip } from "../types";
import { buildStory, driveSeconds, shortPlace, videoDays } from "./story";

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
  it("names places short and gives longer drives more time", () => {
    expect(shortPlace("Srisailam — Mallikarjuna Jyotirlinga")).toBe("Srisailam");
    expect(shortPlace("Check-in Assi Ghat Heritage Stay")).toBe("Assi Ghat Heritage Stay");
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
    // best 3 at Srisailam (favourite first), shown in time order; the stop-less photo goes to the last stop
    const sri = s.days[0].stops[1];
    expect(sri.photos.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    expect(sri.photos[1]).toMatchObject({ caption: "Darshan", by: { initial: "P", name: "Priya", color: "#E11D48" }, time: "11:15 AM" });
    expect(s.days[0].stops[2].photos.map((p) => p.id)).toEqual(["p5"]);
    expect(s.totals).toMatchObject({ km: 288, minutes: 390, stops: 3, photos: 5, days: 1 });
    expect(s.days[0].at).toEqual([0, 1, 2]);
  });

  it("whole trip adds a card per day, photo-only stops without pins, and no photos when off", () => {
    const s = buildStory(trip, [photo("p6", "x1", 3, 9)], { scope: "trip", photos: true });
    expect(s.heading).toBe("South India Circuit");
    expect(s.subtitle).toBe("Dec 2 – Dec 4 • 2 days");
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
});

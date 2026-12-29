import { afterEach, expect, it, vi } from "vitest";
import type { Trip } from "../types";
import * as units from "../units";
import { VideoRenderer } from "./draw";
import { buildStory } from "./story";

const trip = {
  id: "t",
  name: "Circuit",
  code: "X",
  startDate: "2026-12-02",
  theme: "orbit",
  ownerId: "u1",
  memberUserIds: ["u1"],
  members: [{ id: "m1", name: "Shiv", color: "indigo", userId: "u1", role: "owner" }],
  createdAt: 0,
  updatedAt: 0,
  days: [
    {
      title: "Hyderabad to Srisailam",
      stops: [
        { id: "s1", time: "05:30", place: "Hyderabad", note: "", coords: { lat: 17.385, lng: 78.4867 }, legOverride: { km: 213, minutes: 270 } },
        { id: "s2", time: "10:00", place: "Srisailam", note: "", coords: { lat: 16.0726, lng: 78.8686 }, legOverride: { km: 75, minutes: 120 } },
        { id: "s3", time: "16:00", place: "Mahanandi", note: "", coords: { lat: 15.47, lng: 78.62 } },
      ],
    },
  ],
} as unknown as Trip;

/** Every word the video draws, from its first frame to its last */
function words(): string {
  const said: string[] = [];
  const any: unknown = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true });
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (o, k) => (k === "fillText" || k === "strokeText" ? (s: string) => said.push(s) : k === "measureText" ? (s: string) => ({ width: s.length * 8 }) : k in o ? o[k] : any),
    set: (o, k, v) => ((o[k] = v), true),
  });
  const story = buildStory(trip, [], { scope: "trip", photos: false, userId: "u1" });
  const v = new VideoRenderer(story, new Map());
  const end = story.segments[story.segments.length - 1].t1;
  for (let t = 0; t <= end; t += 0.5) v.draw(ctx as unknown as Parameters<VideoRenderer["draw"]>[0], t);
  return said.join("\n");
}

afterEach(() => vi.restoreAllMocks());

it("says miles all the way through on a phone set to miles, and km on one set to km", () => {
  vi.spyOn(units, "getDistanceUnit").mockReturnValue("mi");
  const miles = words();
  expect(miles).toMatch(/179 mi/);
  expect(miles).not.toMatch(/\bkm\b/);
  vi.spyOn(units, "getDistanceUnit").mockReturnValue("km");
  const km = words();
  expect(km).toMatch(/288 km/);
  expect(km).not.toMatch(/\bmi\b/);
});

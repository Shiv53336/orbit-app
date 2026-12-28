import { describe, expect, it } from "vitest";
import type { Member, Trip } from "../types";
import { beaconMark, lookedFor, rollMarks } from "./marks";
import { beaconView, rollCall } from "./rollcall";
import type { SharedPosition } from "./types";

const NOW = Date.UTC(2027, 0, 5, 12);
const spot = { name: "Gate 2", coords: { lat: 26.98, lng: 75.85 } };
const m = (id: string, name: string, userId: string | null = id): Member => ({ id, name, userId, role: "member", color: "indigo" }) as Member;
const at = (uid: string, metresNorth: number, ageMin: number, accuracy = 10, kind?: "bus" | "leader"): SharedPosition => ({ uid, lat: 26.98 + metresNorth / 111_000, lng: 75.85, accuracy, sentAt: NOW - ageMin * 60_000, fixAge: 0, until: NOW + 3_600_000, day: "2027-01-05", ...(kind ? { kind } : {}) });

describe("the leader's map", () => {
  const members = [m("a", "Meera Kulkarni"), m("b", "Kiran Deshmukh"), m("c", "Ravi Shah"), m("d", "Sam Old"), m("e", "Nila Off"), m("f", "Uma Rough")];
  const positions = [at("a", 5, 0), at("b", 5, 2), at("c", 300, 1), at("d", 5, 9), at("f", 200, 0, 900)];
  const marks = rollMarks(rollCall({ members, positions, target: spot.coords, at: "Gate 2", now: NOW, unit: "km" }), spot);

  it("puts those who are there in one bubble, aged by the oldest, and never counts an old position", () => {
    const here = marks.find((x) => x.id === "here")!;
    expect(here).toMatchObject({ kind: "person", tone: "here", text: "2", coords: spot.coords, name: "Gate 2 · 2 min ago" });
  });
  it("says the age on every mark and draws an old one as old, even at the very spot", () => {
    expect(marks.map((x) => x.name)).toEqual(expect.arrayContaining(["Ravi · 1 min ago", "Sam · 9 min ago", "Uma · just now"]));
    expect(marks.find((x) => x.id === "who-d")!.tone).toBe("old");
    for (const x of marks) expect(x.name).toMatch(/just now|ago/);
  });
  it("draws a rough reading as an area, not a dot, and nothing for someone who is not sharing", () => {
    expect(marks.find((x) => x.id === "who-f")).toMatchObject({ rough: true, area: 900 });
    expect(marks.some((x) => x.id === "who-e")).toBe(false);
  });
  it("is a plain meeting point while nobody is there", () => {
    expect(rollMarks(rollCall({ members, positions: [], target: spot.coords, now: NOW }), spot)).toEqual([{ id: "here", kind: "meeting", coords: spot.coords, name: "Gate 2", label: "Meeting point: Gate 2" }]);
  });
});

it("looks for the travellers, not for the people who run the trip: they can't share with themselves", () => {
  const members = [m("o", "Asha"), m("l", "Leader"), m("a", "Meera"), m("n", "Not joined", null)];
  const agency = { members, ownerId: "o", agency: { ownerId: "o", leaders: ["l"], name: "Sunrise" } } as unknown as Trip;
  expect(lookedFor(agency).map((x) => x.id)).toEqual(["a", "n"]);
  expect(lookedFor({ members, ownerId: "o" } as unknown as Trip).map((x) => x.id)).toEqual(["l", "a", "n"]);
});

it("shows the bus with its age, and faded once it was seen a while ago", () => {
  const now = beaconMark(beaconView([at("l", 0, 1, 10, "bus")], NOW)!, undefined, "km");
  expect(now).toMatchObject({ kind: "bus", name: "Bus · 1 min ago" });
  expect(now.tone).toBeUndefined();
  expect(beaconMark(beaconView([at("l", 0, 8, 10, "leader")], NOW, "Asha Rao")!, "Asha Rao", "km")).toMatchObject({ kind: "leader", text: "AR", name: "Asha · 8 min ago", tone: "old" });
});

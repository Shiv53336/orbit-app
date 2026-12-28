import { describe, expect, it } from "vitest";
import { ageOf, beaconView, classify, nowFor, rollCall, FRESH_MS } from "./rollcall";
import type { SharedPosition } from "./types";

const BUS = { lat: 26.9239, lng: 75.8267 };
const north = (m: number) => ({ lat: BUS.lat + m / 111_320, lng: BUS.lng });
const NOW = new Date(2027, 0, 12, 17, 6).getTime();
const MIN = 60_000;
/** A shared position `m` metres from the bus, sent `ago` minutes back */
const pos = (uid: string, m: number, ago = 1, accuracy = 12, over: Partial<SharedPosition> = {}): SharedPosition => ({ uid, ...north(m), accuracy, sentAt: NOW - ago * MIN, fixAge: 0, until: NOW + 6 * 3_600_000, day: "2027-01-12", ...over });
const members = [
  { id: "m1", name: "Meera Kulkarni", userId: "meera" },
  { id: "m2", name: "Kiran Deshmukh", userId: "kiran" },
  { id: "m3", name: "Asha Rao", userId: "asha" },
  { id: "m4", name: "Nana Patil", userId: "nana" },
  { id: "m5", name: "Dev Joshi", userId: "dev" },
  { id: "m6", name: "Lata Joshi", userId: null },
];
const roll = (positions: SharedPosition[], over: object = {}) => rollCall({ members, positions, target: BUS, at: "the bus", now: NOW, unit: "km", ...over });
const row = (s: ReturnType<typeof roll>, id: string) => s.rows.find((r) => r.memberId === id)!;

describe("where a reading puts someone", () => {
  it("at the meeting point only on a sure reading", () => {
    expect(classify(20, 15)).toBe("here");
    expect(classify(50, 50)).toBe("here");
    expect(classify(20, 90)).toBe("unsure"); // could be 110 m off
    expect(classify(60, 10)).toBe("coming");
  });
  it("far only when even the nearest it could be is far", () => {
    expect(classify(1_100, 20)).toBe("far");
    expect(classify(5_000, 800)).toBe("far");
    // The rival apps' mistake: a 3 km doubt is not "across town"
    expect(classify(2_500, 3_000)).toBe("unsure");
    expect(classify(900, 400)).toBe("unsure");
    expect(classify(1_100, 140)).toBe("far");
  });
});

describe("roll call from shared positions", () => {
  const s = roll([pos("asha", 15), pos("meera", 250), pos("kiran", 1_100, 2), pos("nana", 300, 12), pos("dev", 400, 1, 900)]);
  it("counts who is at the bus, and says it in one line", () => {
    expect(s.headline).toBe("1 of 6 is at the bus");
    expect(s.counts).toEqual({ here: 1, coming: 1, far: 1, unsure: 1, stale: 1, off: 1 });
    expect(roll([pos("asha", 15), pos("meera", 30)]).headline).toBe("2 of 6 are at the bus");
  });
  it("on the way: distance, and walking minutes as an estimate", () => {
    expect(row(s, "m1")).toMatchObject({ status: "coming", walkMin: 5, line: "250 m away, about 5 min walk. Seen 1 min ago" });
    expect(row(s, "m1").dot).toMatchObject({ current: true, accuracy: 12 });
  });
  it("far: over a kilometre", () => {
    expect(row(s, "m2")).toMatchObject({ status: "far", line: "1.1 km away, about 22 min walk. Seen 2 min ago" });
  });
  it("here", () => {
    expect(row(s, "m3")).toMatchObject({ status: "here", line: "At the bus. Seen 1 min ago" });
  });
  it("a rough reading is an area, never a place", () => {
    expect(row(s, "m5")).toMatchObject({ status: "unsure", line: "Somewhere within about 1.3 km: their phone gives only a rough position. Seen 1 min ago" });
    expect(row(s, "m5").walkMin).toBeUndefined();
  });
  it("never shows an old position as where someone is now", () => {
    const r = row(s, "m4");
    expect(r).toMatchObject({ status: "stale", seen: "Last seen 12 min ago", line: "Last seen 12 min ago, 300 m away" });
    expect(r.dot?.current).toBe(false);
    // Someone last seen AT the bus a while ago is not counted as there
    const old = roll([pos("asha", 10, 9)]);
    expect(old.counts.here).toBe(0);
    expect(row(old, "m3").line).toBe("Last seen 9 min ago, at the bus");
    // The edge: three minutes is still now, a moment more is not
    expect(row(roll([pos("asha", 10, 3)]), "m3").status).toBe("here");
    expect(row(roll([pos("asha", 10, 3, 12, { fixAge: 5_000 })]), "m3").status).toBe("stale");
  });
  it("a reading that was already old when it was sent counts as old", () => {
    expect(ageOf({ sentAt: NOW - MIN, fixAge: 90_000 }, NOW)).toBe(150_000);
    expect(FRESH_MS).toBe(180_000);
  });
  it("not sharing, and not on Orbit, are said apart", () => {
    const none = roll([]);
    expect(row(none, "m1").line).toBe("Not sharing location");
    expect(row(none, "m6").line).toBe("Not on Orbit yet");
    expect(none.headline).toBe("0 of 6 are at the bus");
  });
  it("a position past its day is not used", () => {
    expect(row(roll([pos("asha", 10, 1, 12, { until: NOW - 1 })]), "m3").status).toBe("off");
  });
  it("lists the people to chase first, the farthest at the top", () => {
    expect(s.rows.map((r) => r.status)).toEqual(["far", "coming", "unsure", "stale", "off", "here"]);
  });
  it("flags who can't walk it before the bus leaves", () => {
    const soon = roll([pos("meera", 250), pos("kiran", 1_100)], { leavesAt: NOW + 10 * MIN });
    expect(row(soon, "m1").late).toBeUndefined();
    expect(row(soon, "m2").late).toBe(true);
  });
  it("tells the leader what the count can't know", () => {
    expect(s.note).toBe("3 can't be placed: not sharing, not seen lately, or only a rough position. Positions come only from phones with Orbit open, so count heads before you leave.");
    const all = rollCall({ members: members.slice(0, 1), positions: [pos("meera", 5)], target: BUS, now: NOW });
    expect(all.headline).toBe("1 of 1 is at the meeting point");
    expect(all.note).toBe("Positions come from phones with Orbit open. Count heads before you leave.");
  });
  it("a leader's phone with a slow clock doesn't make positions look fresher than they are", () => {
    // The leader's clock is 10 minutes behind: one fresh position arrives "from the future"
    const slow = NOW - 10 * MIN;
    const list = [pos("asha", 10, 0), pos("meera", 250, 8)];
    expect(nowFor(list, slow)).toBe(NOW);
    const r = rollCall({ members, positions: list, target: BUS, now: slow, unit: "km" });
    expect(row(r, "m1").status).toBe("stale"); // 8 minutes old, not "2 minutes in the future"
    expect(row(r, "m3").status).toBe("here");
  });
});

describe("the leader's or the bus's position, for travellers", () => {
  it("shows it with its age", () => {
    expect(beaconView([pos("ravi", 0, 1, 10, { kind: "bus" })], NOW)).toMatchObject({ kind: "bus", current: true, line: "The bus, seen 1 min ago" });
    expect(beaconView([pos("ravi", 0, 0, 10, { kind: "leader" })], NOW, "Ravi")).toMatchObject({ kind: "leader", line: "Ravi, seen just now" });
  });
  it("an old one is said to be old, and a very old one is not shown", () => {
    expect(beaconView([pos("ravi", 0, 6, 10, { kind: "bus" })], NOW)).toMatchObject({ current: false, line: "The bus was here 6 min ago" });
    expect(beaconView([pos("ravi", 0, 25, 10, { kind: "bus" })], NOW)).toBeNull();
    expect(beaconView([], NOW)).toBeNull();
    expect(beaconView([pos("ravi", 0, 1, 10, { kind: "bus", until: NOW - 1 })], NOW)).toBeNull();
  });
  it("prefers a fresh position over an old one, and the bus over the leader", () => {
    expect(beaconView([pos("old", 0, 8, 10, { kind: "bus" }), pos("ravi", 50, 1, 10, { kind: "leader" })], NOW)?.uid).toBe("ravi");
    expect(beaconView([pos("bus", 0, 2, 10, { kind: "bus" }), pos("ravi", 50, 1, 10, { kind: "leader" })], NOW)?.uid).toBe("bus");
  });
});

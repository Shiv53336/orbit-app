import { describe, expect, it } from "vitest";
import { PEOPLE_LIMIT } from "../plans";
import { sampleTrip } from "./sample";
import { RECORD_MAX, SAFE_SHARE, recordBytes, valueBytes } from "./size";

/**
 * How big one trip record gets. Firestore refuses a record over 1 MiB, and a trip keeps its plan, members, rooms,
 * groups and roll call in one. The sample trip is a heavy one on purpose: 14 days of 8 stops with a road line saved
 * on every drive, every traveller joined, three hotels' rooms, families, buses, a head count, and the payments,
 * traveller records and half the group's feedback still on the record, as an older app left them.
 */
const SIZES = [50, 100, 150, 250];
const bytes = (travellers: number, noPlan = false) => recordBytes("trips/tsample000000000", sampleTrip({ travellers, noPlan }));

describe("the size of a trip record", () => {
  it("counts a record the way Firestore does", () => {
    expect(valueBytes("abc")).toBe(4);
    expect(valueBytes("é")).toBe(3);
    expect(valueBytes(12)).toBe(8);
    expect(valueBytes(true)).toBe(1);
    expect(valueBytes(null)).toBe(1);
    expect(valueBytes(["ab", 1])).toBe(11);
    expect(valueBytes({ a: "b", gone: undefined })).toBe(4);
    // name (16 + "trips" + id) + fields + 32
    expect(recordBytes("trips/t1", { a: 1 })).toBe(16 + 6 + 3 + 2 + 8 + 32);
  });

  it("the sample trip is a real one: a member, a room at each hotel, a bus, a family and a tick for everyone", () => {
    const t = sampleTrip({ travellers: 84 });
    const guests = t.members.filter((m) => m.role !== "owner" && !t.agency!.leaders!.includes(m.userId!));
    expect(guests).toHaveLength(84);
    expect(t.groups!.filter((g) => g.kind === "bus").map((g) => g.members.length)).toEqual([42, 42]);
    for (const s of t.stays!) expect(new Set(s.rooms.flatMap((r) => r.members)).size).toBe(84);
    expect(t.rollCall!.here).toHaveLength(83);
    expect(Object.keys(t.people!)).toHaveLength(84);
    // Names as long as real ones: 28 characters on average, the longest over 40
    expect(guests.reduce((n, m) => n + m.name.length, 0) / guests.length).toBeGreaterThan(25);
    expect(Math.max(...guests.map((m) => m.name.length))).toBeGreaterThan(40);
  });

  it("stays under half the limit at 50, 100, 150 and 250 travellers, with the heavy plan", () => {
    const measured = SIZES.map((n) => ({ travellers: n, kb: Math.round(bytes(n) / 1024), share: Math.round((bytes(n) / RECORD_MAX) * 100) }));
    // Printed with `npx vitest run lib/groups/size.test.ts`, so the numbers can be read off
    console.info("Trip record size:", measured.map((m) => `${m.travellers} travellers ${m.kb} KB (${m.share}%)`).join(", "));
    for (const n of SIZES) expect(bytes(n), `${n} travellers`).toBeLessThan(RECORD_MAX * SAFE_SHARE);
  });

  it("the people limit is one this measurement covers", () => {
    expect(PEOPLE_LIMIT.big).toBeLessThanOrEqual(Math.max(...SIZES));
    expect(bytes(PEOPLE_LIMIT.big)).toBeLessThan(RECORD_MAX * SAFE_SHARE);
  });

  it("each traveller adds well under 2 KB, so a new field per person is noticed here before it is a problem", () => {
    const each = (bytes(250, true) - bytes(50, true)) / 200;
    expect(each).toBeGreaterThan(300);
    expect(each).toBeLessThan(1500);
    // The people, without the plan, at the limit: a fraction of the record
    expect(bytes(PEOPLE_LIMIT.big, true)).toBeLessThan(RECORD_MAX * 0.25);
  });

  it("the plan is the heavy part, and it does not grow with the group", () => {
    const plan = bytes(50) - bytes(50, true);
    expect(plan).toBeGreaterThan(150_000);
    expect(bytes(250) - bytes(250, true)).toBe(plan);
  });
});

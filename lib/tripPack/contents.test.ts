import { describe, expect, it } from "vitest";
import { roadKey } from "../roads";
import type { NearbyResult } from "../nearby/types";
import type { Stop, Trip } from "../types";
import { canDownloadPack, packAccess } from "./access";
import { packFileUrl, packServerFrom } from "./config";
import { contactCount, contactsPart, planPart, routeCount, stableJSON, ticketFiles } from "./contents";
import { markedPlaces } from "./marked";
import { initialPack, packReducer, type PackState } from "./machine";
import { packBytes, pastPacks, type PackRecord } from "./records";

const stop = (id: string, lat: number, extra: Partial<Stop> = {}): Stop => ({ id, time: "09:00", place: id, note: "", coords: { lat, lng: 78 }, ...extra });
const base: Trip = { id: "t1", name: "Trip", code: "ORB-1", startDate: "2026-12-20", days: [{ title: "D1", stops: [] }], theme: "orbit", ownerId: "u1", memberUserIds: ["u1"], members: [{ id: "m1", name: "Asha", color: "indigo", userId: "u1", role: "owner" }, { id: "m2", name: "Ravi", color: "sky", userId: "u2", role: "member" }], createdAt: 1, updatedAt: 1 };

const NEAR: Record<string, NearbyResult> = {
  a: {
    at: { lat: 27, lng: 78 },
    fetchedAt: 5,
    places: [
      { id: "node/1", kind: "cash", name: "Far Bank", lat: 27.01, lng: 78, metres: 1100 },
      { id: "node/2", kind: "cash", name: "Near Bank", lat: 27.001, lng: 78, metres: 250 },
      { id: "node/3", kind: "medical", name: "Clinic", unnamed: true, lat: 27.02, lng: 78, metres: 2000 },
      { id: "node/4", kind: "veg", name: "Thali House", lat: 27.001, lng: 78.001, metres: 150 },
    ],
  },
};

describe("what goes into a pack", () => {
  it("writes the same bytes for the same plan whatever order its keys came in", () => {
    expect(stableJSON({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}');
    const a = stableJSON(planPart(base));
    const shuffled = Object.fromEntries(Object.entries(base).reverse()) as Trip;
    expect(stableJSON(planPart(shuffled))).toBe(a);
    expect(stableJSON(planPart({ ...base, updatedAt: 99 }))).toBe(a); // a save that changed nothing in the plan
    expect(stableJSON(planPart({ ...base, days: [{ title: "D1 changed", stops: [] }] }))).not.toBe(a);
  });

  it("keeps a typed, empty slot for places marked on the map", () => {
    expect(planPart(base).marked).toEqual([]);
    const marked = [{ id: "p1", kind: "cash" as const, title: "Last cash machine", sub: "Namche Bazaar, Day 2", coords: { lat: 27.8, lng: 86.7 } }];
    expect(planPart(base, marked).marked).toEqual(marked);
  });

  it("carries the places already looked up near stops, and changes nothing for a trip with none", () => {
    expect("nearby" in planPart(base)).toBe(false);
    expect(planPart(base, [], NEAR).nearby).toEqual(NEAR);
  });

  it("lists the leader's own places and the nearest known cash machine and clinic, and nothing else", () => {
    const own = { id: "o1", kind: "toilets" as const, text: "Clean toilets at the east gate, free", by: "u1", at: 1 };
    const days = [{ title: "", stops: [stop("a", 27, { near: [own] }), stop("b", 28)] }, { title: "", stops: [stop("c", 27.0001), { ...stop("d", 0), coords: undefined, near: [own] }] }];
    const list = markedPlaces({ days }, { ...NEAR, c: NEAR.a }, (s) => s.place.toUpperCase());
    expect(list).toEqual([
      { id: "o1", kind: "toilet", title: "Clean toilets at the east gate, free", sub: "Near A, Day 1 · from your leader", coords: { lat: 27, lng: 78 }, day: 1 },
      { id: "node/2", kind: "cash", title: "Near Bank", sub: "Near A, Day 1 · about 5 min walk", coords: { lat: 27.001, lng: 78 }, day: 1 },
      { id: "node/3", kind: "clinic", title: "Clinic", sub: "Near A, Day 1 · about 2.6\u00a0km walk", coords: { lat: 27.02, lng: 78 }, day: 1 },
    ]); // the same machine found again from another stop is one row
    expect(markedPlaces({ days: [{ title: "", stops: [stop("a", 27)] }] }, {}, (s) => s.place)).toEqual([]);
  });

  it("puts the leader's pack with the contacts: agency, leaders by name, rooms, good-to-know, travellers' emergency numbers", () => {
    const trip: Trip = {
      ...base,
      agency: { ownerId: "u1", name: "Sample Himal Treks", phone: "+977 1 5550100", leaders: ["u2"] },
      contacts: [{ id: "c1", name: "Rescue", note: "", phone: "112", urgent: true }, { id: "c2", name: "Driver", note: "BA 2 KHA 1234", phone: "98" }],
      stays: [{ id: "st1", hotel: "Yeti Lodge", when: "2 nights", rooms: [] }],
      info: [{ id: "i1", title: "What to carry", text: "Down jacket" }],
      people: { m2: { phone: "99", food: "veg", emergency: "Meera 98200 00000", idReceived: true } },
    };
    const part = contactsPart(trip);
    expect(part.agency).toEqual({ name: "Sample Himal Treks", phone: "+977 1 5550100", leaders: ["Ravi"] });
    expect(part.contacts).toHaveLength(2);
    expect(part.stays[0].hotel).toBe("Yeti Lodge");
    expect(part.people.m2.emergency).toContain("Meera");
    expect(contactCount(trip)).toEqual({ urgent: 1, all: 4 });
    expect(contactsPart(base)).toMatchObject({ agency: null, contacts: [], stays: [], info: [], people: {} });
    expect(contactCount(base)).toEqual({ urgent: 0, all: 0 });
  });

  it("counts the drives whose road is saved", () => {
    const a = stop("a", 17);
    const b = stop("b", 16.5);
    const c = stop("c", 16);
    const withRoad = { ...a, road: { key: roadKey(a, b), km: 60, minutes: 70, line: "x" } };
    expect(routeCount([{ stops: [withRoad, b] }, { stops: [c] }])).toEqual({ saved: 1, legs: 2 });
    expect(routeCount([{ stops: [] }])).toEqual({ saved: 0, legs: 0 });
    // A trek's legs follow no road: nothing to save, nothing counted as missing
    expect(routeCount([{ stops: [a, { ...b, place: "Trek to b" }, { ...c, place: "Trek to c" }] }])).toEqual({ saved: 0, legs: 0 });
  });

  it("lists every document that has a file", () => {
    const docs = [
      { id: "d1", title: "Flight", file: { blobKey: "k1", name: "f.pdf", mime: "application/pdf", bytes: 10 } },
      { id: "d2", title: "PNR only", file: null },
      { id: "d3", title: "", file: { blobKey: "k3", name: "permit.jpg", mime: "image/jpeg", bytes: 20 } },
    ];
    expect(ticketFiles(docs)).toEqual([{ docId: "d1", title: "Flight", blobKey: "k1", bytes: 10 }, { docId: "d3", title: "permit.jpg", blobKey: "k3", bytes: 20 }]);
  });
});

describe("settings and the pricing switch", () => {
  it("lets everyone save a pack for now: the one place to change when pricing is decided", () => {
    expect(canDownloadPack({ id: "t1", plan: "free" }, { id: "u1" })).toBe(true);
    expect(packAccess({ id: "t1" }, { id: "u1" })).toEqual({ allowed: true });
  });

  it("reads the pack server address, and treats a missing or broken one as no server", () => {
    expect(packServerFrom(undefined)).toBeNull();
    expect(packServerFrom("  ")).toBeNull();
    expect(packServerFrom("maps.example.com")).toBeNull();
    expect(packServerFrom("ftp://maps.example.com")).toBeNull();
    expect(packServerFrom("https://maps.example.com/packs/")).toBe("https://maps.example.com/packs");
    expect(packFileUrl("https://maps.example.com/packs", "files/a.pmtiles")).toBe("https://maps.example.com/packs/files/a.pmtiles");
    expect(packFileUrl("https://maps.example.com/packs", "https://cdn.example.com/a.pmtiles")).toBe("https://cdn.example.com/a.pmtiles");
  });
});

describe("packs kept on the phone", () => {
  const ready = (mapBytes: number): PackState => packReducer(initialPack(), { type: "checked", at: 1, parts: [{ id: "map", status: "saved", done: mapBytes, total: mapBytes }, { id: "plan", status: "saved", done: 1, total: 1 }, { id: "tickets", status: "none", done: 0, total: null }, { id: "contacts", status: "none", done: 0, total: null }] });
  const rec = (tripId: string, endISO: string, mapBytes: number): PackRecord => ({ tripId, tripName: tripId, endISO, state: ready(mapBytes), plan: { bytes: 2000, sha256: "x" } });

  it("offers packs of trips that ended more than two days ago, biggest first", () => {
    const all = { goa: rec("goa", "2026-12-10", 5_000_000), coorg: rec("coorg", "2026-11-02", 30_000_000), live: rec("live", "2026-12-26", 9_000_000), next: rec("next", "2027-01-15", 1), never: { ...rec("never", "2026-01-01", 0), state: initialPack() } };
    expect(pastPacks(all, "2026-12-27").map((r) => r.tripId)).toEqual(["coorg", "goa"]);
    expect(pastPacks(all, "2026-12-29").map((r) => r.tripId)).toEqual(["coorg", "live", "goa"]);
  });

  it("counts what removing a pack gives back: the map and the small copies, not the vault's files", () => {
    expect(packBytes(rec("a", "2026-12-10", 5_000_000))).toBe(5_002_000);
    const partial = rec("b", "2026-12-10", 0);
    partial.state = packReducer(packReducer(initialPack(), { type: "start" }), { type: "progress", id: "map", done: 700, total: 9000 });
    expect(packBytes(partial)).toBe(2700);
  });
});

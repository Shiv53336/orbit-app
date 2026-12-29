import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Member, Trip, TripDoc } from "../types";
import { alertsFor, forEveryone, lacking, ticketArt, ticketKind, ticketSets, titleWithoutName } from "./ticketSets";

const M = (id: string, name: string, userId: string | null = null): Member => ({ id, name, color: "indigo", userId, role: "member" });
const trip = {
  ownerId: "agent",
  agency: { ownerId: "agent", name: "SH", leaders: ["lead"] },
  members: [M("own", "Shiv Rao", "agent"), M("l", "Mahesh Gokhale", "lead"), M("a", "Asha Kulkarni", "ua"), M("b", "Ravi Shah", "ub"), M("c", "Asha Patil"), M("d", "Rohan Patil")],
} as unknown as Trip;
let at = 0;
const D = (id: string, x: Partial<TripDoc> = {}): TripDoc => ({ id, tripId: "t", title: id, category: "Tickets & Darshan", stopId: null, day: null, code: "", details: "", file: { blobKey: `doc-t-${id}-1`, name: `${id}.pdf`, mime: "application/pdf", bytes: 1 }, visibility: "shared", createdAt: ++at, createdBy: "agent", ...x });
const sets = (docs: TripDoc[], uid = "agent") => ticketSets(docs, trip, uid);

describe("what is on the Tickets page", () => {
  it("a private paper of the agency's is never offered to be sent, a private ticket is", () => {
    const out = sets([D("train", { visibility: "private" }), D("invoice", { visibility: "private", category: "Other" }), D("voucher", { visibility: "private", category: "Hotels & Stays" }), D("id", { visibility: "private", category: "Personal IDs" }), D("shared id", { category: "Personal IDs" })]);
    expect(out.map((s) => [s.title, s.sent])).toEqual([["train", false]]);
  });
  it("leaves out someone else's private ticket, what a traveller added, and an empty note", () => {
    expect(sets([D("x", { visibility: "private", createdBy: "lead" }), D("mine", { createdBy: "ua" }), D("note", { file: null })])).toEqual([]);
    expect(sets([D("lead's", { createdBy: "lead" }), D("ref", { file: null, code: "PNR 1" })])).toHaveLength(2);
  });
});

describe("one card for what belongs together", () => {
  it("the files of one upload are one ticket; two tickets that share a name are not", () => {
    const out = sets([D("1", { title: "Train tickets 1/2" }), D("2", { title: "Train tickets 2/2" }), D("3", { title: "Entry" }), D("4", { title: "Entry" })]);
    expect(out.map((s) => [s.title, s.docs.length, s.who])).toEqual([
      ["Train tickets", 2, "all"],
      ["Entry", 1, "all"],
      ["Entry", 1, "all"],
    ]);
  });
  it("a pass for each person is one card, whether the name is in the title or not", () => {
    const out = sets([D("1", { title: "Asha Kulkarni, train ticket", forMemberId: "a", stopId: "s1" }), D("2", { title: "Train ticket", forMemberId: "b", stopId: "s1" }), D("3", { title: "train ticket - Rohan Patil", forMemberId: "d", stopId: "s1" })]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "Train ticket", who: "each", for: ["a", "b", "d"], sent: true });
  });
  it("another stop, or not sent yet, is another card; one person's ticket is theirs", () => {
    const out = sets([D("1", { title: "Pass", forMemberId: "a", stopId: "s1" }), D("2", { title: "Pass", forMemberId: "b", stopId: "s2" }), D("3", { title: "Pass", forMemberId: "c", stopId: "s1", visibility: "private" })]);
    expect(out.map((s) => [s.who, s.sent])).toEqual([
      ["one", true],
      ["one", true],
      ["one", false],
    ]);
  });
  it("two files for one person stay that person's ticket", () => {
    expect(sets([D("1", { title: "Flight", forMemberId: "a" }), D("2", { title: "Flight", forMemberId: "a" })])[0]).toMatchObject({ who: "one", for: ["a"] });
  });
  it("a name in a title is dropped only when all of it is there", () => {
    expect(titleWithoutName("Asha's birthday show", "Asha Patil")).toBe("Asha's birthday show");
    expect(titleWithoutName("Patil Asha: flight", "Asha Patil")).toBe("Flight");
    expect(titleWithoutName("Asha Patil", "Asha Patil")).toBe("Asha Patil");
    expect(titleWithoutName("Train tickets for Asha Patil", "Asha Patil")).toBe("Train tickets");
    expect(titleWithoutName("Asha Patil's train ticket to Goa", "Asha Patil")).toBe("Train ticket to Goa");
    expect(titleWithoutName("Ticket for: Asha Patil", "Asha Patil")).toBe("Ticket");
  });
});

describe("a ticket for someone who has left the trip", () => {
  it("stands alone, and is never part of what the others get", () => {
    const out = sets([D("1", { title: "Pass", forMemberId: "a" }), D("2", { title: "Pass", forMemberId: "b" }), D("3", { title: "Pass", forMemberId: "left" }), D("4", { title: "Meera Iyer, flight", forMemberId: "left2", visibility: "private" })]);
    expect(out.map((s) => [s.title, s.who, s.for.length, s.sent, s.gone])).toEqual([
      ["Pass", "each", 2, true, false],
      ["Pass", "one", 1, true, true],
      ["Meera Iyer, flight", "one", 1, false, true],
    ]);
  });
  it("someone linked to their account since is not gone", () => {
    const linked = { ...trip, members: trip.members.map((m) => (m.id === "c" ? { ...m, was: ["old"] } : m)) } as Trip;
    expect(ticketSets([D("1", { title: "Flight", forMemberId: "old" })], linked, "agent")[0]).toMatchObject({ for: ["c"], gone: false });
  });
});

describe("who has none", () => {
  const each = (ids: string[], sent = true) => ({ who: "each" as const, for: ids, sent });
  it("is said once at least half have theirs, and never about tour leaders", () => {
    expect(lacking(each(["a", "b", "c"]), trip)).toEqual(["d"]);
    expect(lacking(each(["a", "b"]), trip)).toEqual(["c", "d"]);
    expect(lacking(each(["a", "b", "c", "d"]), trip)).toEqual([]);
    expect(lacking({ who: "one", for: ["a"], sent: true }, trip)).toEqual([]);
    expect(lacking(each(["a", "b", "c"], false), trip)).toEqual([]);
  });
  it("everyone has it: a group ticket, or a pass for each", () => {
    expect(forEveryone({ who: "all", for: [] }, trip)).toBe(true);
    expect(forEveryone(each(["a", "b", "c", "d"]), trip)).toBe(true);
    expect(forEveryone(each(["a", "b", "c"]), trip)).toBe(false);
  });
});

it("picks a picture from the title's own words", () => {
  const all = (...titles: string[]) => titles.map(ticketKind);
  expect(all("Vande Bharat Express", "Flight to Bali", "Sunrise boat ride", "Special entry darshan", "PNR 88", "Businessmen", "Entry tickets")).toEqual(["train", "flight", "boat", "temple", "ticket", "ticket", "ticket"]);
  // A cab at the airport is no plane
  expect(all("Taxi to the hotel", "Airport cab", "Airport transfer", "Bus pass")).toEqual(["taxi", "taxi", "taxi", "bus"]);
  // Each house of prayer is its own, and so is a park
  expect(all("Notre-Dame Cathedral", "Blue Mosque entry", "Fushimi Inari shrine", "Fort entry", "Disneyland Park", "Theme park day pass", "Van Gogh Museum")).toEqual(["church", "mosque", "shrine", "fort", "park", "park", "museum"]);
  // A concert is not an aarti
  expect([ticketArt("Concert at the O2"), ticketArt("Ganga aarti"), ticketArt("Notre-Dame Cathedral"), ticketArt("Airport cab")]).toEqual(["/art/tix-ticket.jpg", "/art/tix-show.jpg", "/art/p-church.jpg", "/art/p-car.jpg"]);
});
it("every picture is there", () => {
  for (const t of ["Train", "Flight", "Boat", "Bus", "Taxi", "Aarti", "Museum", "Concert", "Temple", "Church", "Mosque", "Shrine", "Pagoda", "Stupa", "Fort", "Castle", "Palace", "Park", "Eiffel Tower", "Monument", "PNR"]) expect(existsSync(`public${ticketArt(t)}`), t).toBe(true);
});

describe("many alerts at once", () => {
  const M = (id: string, userId: string | null) => ({ id, name: id, color: "indigo", userId, role: "member" }) as Trip["members"][number];
  it("one for each person who has joined, and how many go without", () => {
    const members = [...Array.from({ length: 34 }, (_, i) => M(`m${i}`, `u${i}`)), M("x", null)];
    const docs = members.flatMap((m) => [D(`${m.id}-1`, { forMemberId: m.id }), D(`${m.id}-2`, { forMemberId: m.id })]);
    const out = alertsFor([...docs, D("all")], members);
    expect([out.tell.length, out.tell[0].length, out.quiet]).toEqual([30, 2, 4]);
    expect(alertsFor(docs.slice(0, 4), members)).toMatchObject({ quiet: 0 });
  });
});

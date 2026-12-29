/** The agency's Home and Manage: the faults found in the redesign (AGH, AGM), each with the case that showed it. */
import { afterEach, describe, expect, it } from "vitest";
import { copyExtras, feedbackSummary, tripsToRefresh } from "./agency";
import { withPrivate, type OwnCopy } from "./agencyPrivate";
import { NO_DATES, tripWhen } from "./dates";
import { departureRows } from "./desk";
import { labelFor } from "./groups/seats";
import { countdown } from "./location/meetingPoint";
import { afterwards, driverOf, isRideStop, nightStand, roomStand, tonight } from "./manage";
import { paperOf, usualPaper } from "./paperAsked";
import { copiesToSend } from "./pay/copies";
import { doToday } from "./people";
import { bookingArt, bookingPic } from "./paperArt";
import { setZoneLookup } from "./tripClock";
import type { Member, Stay, Trip, TripContact } from "./types";

const m = (id: string, userId: string | null = null): Member => ({ id, name: `Person ${id}`, color: "sky", userId, role: "member" });
const trip = (over: Partial<Trip> = {}): Trip =>
  ({ id: "t", name: "Goa", startDate: "2027-01-08", days: [{ title: "", stops: [] }], ownerId: "o", members: [m("o", "o"), m("a", "ua"), m("b"), m("c")], agency: { ownerId: "o", name: "Agency", phone: "+91 98200 00000", leaders: [] }, ...over }) as Trip;
const rooms = (id: string, hotel: string, who: string[][]): Stay => ({ id, hotel, when: "", rooms: who.map((members, i) => ({ id: `${id}${i}`, no: `${i}`, kind: "Twin", members })) }) as Stay;
const at = (place: string, lat: number, lng: number) => ({ id: place, time: "10:00", place, note: "", coords: { lat, lng } });
const inPlace = (place: string, lat: number, lng: number) => trip({ days: [{ title: "", stops: [at(place, lat, lng)] }] as unknown as Trip["days"] });

afterEach(() => setZoneLookup(null));

describe("Home", () => {
  it("AGH-1: the same tour a year apart has its year", () => {
    const now = new Date(2026, 11, 29);
    expect(tripWhen({ startDate: "2025-12-09", days: [{}] as Trip["days"] }, now)).toMatch(/2025/);
    expect(tripWhen({ startDate: "2026-12-09", days: [{}] as Trip["days"] }, now)).not.toMatch(/2026/);
    expect(tripWhen({ startDate: "2026-12-09", days: [{}] as Trip["days"] }, now, true)).toMatch(/2026/);
    expect(tripWhen({ startDate: NO_DATES, days: [{}, {}] as Trip["days"] }, now, true)).toBe("2 days, dates to pick");
  });
  it("AGH-8, 9: IDs stay on the list on the days of the trip, and one person hasn't joined", () => {
    const now = new Date(2027, 0, 8, 7);
    expect(doToday([trip()], now, String).map((d) => [d.title, d.text])).toEqual([["3 photo IDs missing", "Goa starts today"]]);
    const soon = doToday([trip({ members: [m("o", "o"), m("a", "ua"), m("b")] })], new Date(2027, 0, 5), String);
    expect(soon.map((d) => d.title)).toContain("1 hasn't joined");
  });
});

describe("Manage", () => {
  it("AGM-3: a museum, a street and a hotel are no bus", () => {
    for (const no of ["Van Gogh Museum", "Marine Drive", "Vanilla farm", "Van der Berg Hotel", "Carnival"]) expect(isRideStop(no)).toBe(false);
    for (const yes of ["Bus to Sarnath", "Airport transfer", "Drive to Agra", "Mini van", "Van to the pier", "Jeep safari"]) expect(isRideStop(yes)).toBe(true);
    const c = (name: string, note = ""): TripContact => ({ id: name, name, note, phone: "+31 20 000 0000" }) as TripContact;
    expect(driverOf([c("Van der Berg Hotel"), c("Hotel desk", "bus parking behind")])).toBeNull();
    expect(driverOf([c("Van der Berg Hotel"), c("Ramesh", "Bus UP65")])?.name).toBe("Ramesh");
    expect(driverOf([c("Kees van Dijk", "Driver")])?.name).toBe("Kees van Dijk");
  });
  it("AGM-4: tomorrow is the trip's own tomorrow, not the viewer's", () => {
    // Whatever zone this test runs in: a trip whose clock reads the next day at this moment
    setZoneLookup(() => "Pacific/Kiritimati");
    const t = { startDate: "2027-01-08", days: [{ title: "", stops: [at("Gate", 1.9, -157.4)] }] as unknown as Trip["days"] };
    const now = Date.parse("2027-01-08T00:00:00Z"); // 2 PM on 8 January there
    expect(countdown(t, { day: 1, leavesAt: "16:30" }, now)?.line).toBe("Bus leaves at 4:30 PM, in 2 h 30 min");
    expect(countdown(t, { day: 2, leavesAt: "09:00" }, now)?.line).toBe("Bus leaves at 9:00 AM tomorrow");
  });
  it("AGM-7, 25: tonight is about tonight's hotel, and finds the right one", () => {
    const stays = [rooms("x", "Taj", [["a"]]), rooms("y", "Taj View Palace", [["a"], ["b"], ["c"]])];
    const night = tonight({ stays }, { stay: "Taj View Palace" })!;
    expect(night).toMatchObject({ hotel: "Taj View Palace", rooms: 3 });
    expect(nightStand(trip({ stays }), night.stay)).toEqual({});
    expect(nightStand(trip({ stays }), stays[0])).toEqual({ pill: "2 left", tone: "warn" });
    expect(tonight({ stays }, { stay: "The Taj, Agra" })?.rooms).toBe(1);
  });
  it("AGM-8: nothing is left to do after the trip", () => {
    expect(afterwards({ text: "2 of 3 placed", pill: "1 left", tone: "warn" })).toEqual({ text: "2 of 3 placed" });
  });
  it("AGM-12: a passport abroad, a photo ID at home and where an ID card is enough, or what the agency chose", () => {
    setZoneLookup((c) => (c.lat < 0 ? "Asia/Makassar" : c.lng < 86 && c.lat > 27 ? "Asia/Kathmandu" : "Asia/Kolkata"));
    expect(usualPaper(inPlace("Ubud", -8.51, 115.26))).toBe("passport");
    expect(usualPaper(inPlace("Nagpur", 21.15, 79.09))).toBe("id");
    expect(usualPaper(inPlace("Pokhara", 28.21, 83.98))).toBe("id");
    const t = inPlace("Ubud", -8.51, 115.26);
    expect(paperOf({ ...t, agency: { ...t.agency!, paper: "consent" } }).More).toBe("Consent forms");
    // A number with no country code says nothing about where the agency is
    expect(usualPaper({ ...t, agency: { ...t.agency!, phone: "98200 00000" } })).toBe("id");
  });
  it("AGM-13: a long name without spaces ends in dots", () => {
    const thai = "ประตูทางเข้าหลักวัดพระศรีรัตนศาสดารามในพระบรมมหาราชวังกรุงเทพ";
    const cut = labelFor(thai, 40);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(40);
    // Never a vowel sign or tone left without its letter
    expect(/^\p{M}/u.test(thai.slice(cut.length - 1))).toBe(false);
    expect(labelFor("Hotel lobby by the main entrance gate of the palace", 40)).toBe("Hotel lobby by the main entrance gate");
  });
  it("AGM-21: one booking, one picture", () => {
    const boat = { title: "Boat for 40, sunrise", category: "Tickets & Darshan" as const, stopId: null };
    // To-do draws it with bookingArt, Manage and Notifications with bookingPic
    expect(bookingPic(boat, trip())).toBe("/art/tix-boat.jpg");
    expect(bookingPic(boat, trip())).toBe(bookingArt(boat));
  });
  it("AGM-23: whoever answered was asked", () => {
    const f = { overall: 5, stay: 5, food: 5, leader: 5, text: "", at: 1 };
    expect(feedbackSummary(trip({ feedback: { a: f, b: f } }))).toMatchObject({ answered: 2, total: 2 });
  });
  it("AGM-24: the rooms of every hotel are counted", () => {
    expect(roomStand(trip({ members: [m("o", "o")], stays: [rooms("x", "A", [[], []]), rooms("y", "B", [[], [], []])] }))).toEqual({ text: "5 rooms ready in 2 hotels" });
  });
  it("AGM-5: a traveller learns whether their own paper came in, and nothing about anyone else", () => {
    const rec = (idReceived: boolean) => ({ phone: "1", food: "", emergency: "", idReceived });
    const t = trip({ people: { a: rec(true), b: rec(false) } });
    const { set } = copiesToSend(t, {});
    expect(set).toEqual({ ua: { price: 0, currency: "INR", paid: {}, noPrice: true, paperIn: true } });
    const seen = withPrivate({ ...t, memberUserIds: ["o", "ua"] } as Trip, { pay: null, mine: set.ua as OwnCopy, feedback: {} }, "ua");
    expect(seen.pay).toBeUndefined();
    expect(seen.people).toEqual({ a: { phone: "", food: "", emergency: "", idReceived: true } });
    // An agency that keeps no such list asks nobody
    expect(copiesToSend(trip(), {}).set).toEqual({});
    expect(copiesToSend(t, set).set).toEqual({});
  });
});

describe("a trip without dates, and what a trip carries", () => {
  it("has no day count, and its pay dates are not moved by centuries", () => {
    expect(departureRows([trip({ startDate: NO_DATES })], new Date(2026, 11, 29))[0].status).toBe("No dates yet");
    const pay = { price: 100, currency: "INR" as const, due: "2027-01-01", paid: {} };
    expect(copyExtras(trip({ pay }), NO_DATES).pay?.due).toBeNull();
    expect(copyExtras(trip({ pay }), "2027-02-08").pay?.due).toBe("2027-02-01");
  });
  it("keeps its seats and its paper when the agency's details change", () => {
    const t = trip();
    t.agency = { ...t.agency!, seats: 40, paper: "passport" };
    const [out] = tripsToRefresh([t], "o", { name: "New name" } as Parameters<typeof tripsToRefresh>[2], new Date(2026, 11, 29));
    expect(out.agency).toMatchObject({ seats: 40, paper: "passport" });
  });
});

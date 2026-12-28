import { afterEach, describe, expect, it } from "vitest";
import { emergencyNumber } from "./emergency";
import { driverOf, idStand, leadStand, noteLine, payStand, roomStand, ticketStand, tonight } from "./manage";
import { setZoneLookup } from "./tripClock";
import type { Member, Trip, TripDoc } from "./types";

const m = (id: string, userId: string | null = null): Member => ({ id, name: `Person ${id}`, color: "sky", userId, role: "member" });
const base = (over: Partial<Trip> = {}): Trip =>
  ({ id: "t", name: "Trip", startDate: "2027-01-08", days: [{ title: "", stops: [] }], ownerId: "o", members: [m("o", "o"), m("a", "a"), m("b"), m("c")], agency: { ownerId: "o", name: "Agency", leaders: [] }, ...over }) as Trip;
const fmt = (n: number) => `$${n}`;
const TODAY = "2026-12-28";

describe("where a trip's papers stand", () => {
  it("payments: no price, still due, late, all paid", () => {
    expect(payStand(base(), TODAY, fmt)).toEqual({ text: "No price set" });
    const pay = { price: 100, currency: "USD" as const, due: "2027-01-01", paid: { a: 100, b: 40 } };
    expect(payStand(base({ pay } as Partial<Trip>), TODAY, fmt)).toEqual({ text: "1 of 3 paid", pill: "$160 due", tone: "warn" });
    expect(payStand(base({ pay: { ...pay, due: "2026-12-01" } } as Partial<Trip>), TODAY, fmt)).toEqual({ text: "1 of 3 paid, $160 late", pill: "$160 due", tone: "bad" });
    expect(payStand(base({ pay: { ...pay, paid: { a: 100, b: 100, c: 100 } } } as Partial<Trip>), TODAY, fmt)).toEqual({ text: "3 of 3 paid", pill: "All paid", tone: "good" });
    expect(payStand(base({ pay, members: [m("o", "o")] } as Partial<Trip>), TODAY, fmt)).toEqual({ text: "$100 each" });
  });
  it("ID cards", () => {
    const yes = { phone: "", food: "", emergency: "", idReceived: true };
    expect(idStand(base({ people: { a: yes } }))).toEqual({ text: "1 of 3 in", pill: "2 missing", tone: "warn" });
    expect(idStand(base({ people: { a: yes, b: yes, c: yes } }))).toMatchObject({ pill: "All in", tone: "good" });
    expect(idStand(base({ members: [m("o", "o")] }))).toEqual({ text: "Asked when people join" });
  });
  it("rooms: the hotel with the most people left speaks for all", () => {
    const stay = (id: string, members: string[]) => ({ id, hotel: id, when: "", rooms: [{ id: `${id}1`, no: "1", kind: "Triple", members }] });
    expect(roomStand(base())).toEqual({ text: "No hotel yet" });
    expect(roomStand(base({ stays: [stay("x", [])] }))).toMatchObject({ pill: "To start" });
    expect(roomStand(base({ stays: [stay("x", ["a", "b", "c"]), stay("y", ["a"])] }))).toEqual({ text: "1 of 3 placed", pill: "2 left", tone: "warn" });
    expect(roomStand(base({ stays: [stay("x", ["a", "b", "c"])] }))).toMatchObject({ pill: "Done", tone: "good" });
  });
  it("tickets: nothing, one for the group, one each", () => {
    const doc = (forMemberId?: string): TripDoc => ({ visibility: "shared", file: { blobKey: "k", name: "n", mime: "", bytes: 1 }, category: "Tickets & Darshan", ...(forMemberId ? { forMemberId } : {}) }) as TripDoc;
    expect(ticketStand(base(), [], false)).toEqual({ text: "Nothing shared yet" });
    expect(ticketStand(base(), [], true)).toMatchObject({ pill: "To share" });
    expect(ticketStand(base(), [doc()], false)).toMatchObject({ pill: "Shared", tone: "good" });
    expect(ticketStand(base(), [doc("a")], false)).toEqual({ text: "2 people without one", pill: "2 missing", tone: "warn" });
    // A hotel voucher is not a ticket
    expect(ticketStand(base(), [{ ...doc(), category: "Hotels & Stays" }], false)).toEqual({ text: "Nothing shared yet" });
  });
  it("tour leaders: nobody, invited, to confirm, leading", () => {
    expect(leadStand(base())).toMatchObject({ title: "Tour leader", text: "Nobody yet", pill: "To choose" });
    const picked = base({ members: [...base().members, { ...m("l"), name: "Rohini Sathe" }], agency: { ownerId: "o", name: "Agency", leaders: [], toLead: [{ id: "c", member: "l", added: true }] } });
    expect(leadStand(picked)).toMatchObject({ text: "Waiting for Rohini to join", pill: "Invited" });
    expect(leadStand({ ...picked, members: [...picked.members, { ...m("j", "uj"), name: "Rohini" }] })).toMatchObject({ text: "Rohini", pill: "To confirm" });
    const lead = leadStand(base({ agency: { ownerId: "o", name: "Agency", leaders: ["a"] } }));
    expect(lead.pill).toBeUndefined();
  });
});

describe("the day itself", () => {
  it("tonight's hotel, with the rooms the group has there", () => {
    const stays = [
      {
        id: "s",
        hotel: "Hotel Bliss",
        when: "",
        rooms: [
          { id: "1", no: "1", kind: "", members: ["a"] },
          { id: "2", no: "2", kind: "", members: [] },
        ],
      },
    ];
    expect(tonight(base({ stays }), { stay: "Hotel Bliss, Tirupati" })).toMatchObject({ hotel: "Hotel Bliss, Tirupati", rooms: 1 });
    expect(tonight(base({ stays }), { stay: "Another one" })).toMatchObject({ rooms: 0, stay: null });
    expect(tonight(base({ stays }), {})).toBeNull();
  });
  it("finds the driver, by name or by note, and only with a number to ring", () => {
    const c = (name: string, note: string, phone = "1") => ({ id: name, name, note, phone });
    expect(driverOf([c("Hotel", "Front desk"), c("Ramesh", "Bus driver, AP 03")])?.name).toBe("Ramesh");
    expect(driverOf([c("Suresh, driver", "", "")])).toBeNull();
    expect(driverOf(undefined)).toBeNull();
  });
  it("drops a note's own time once the day has moved", () => {
    const moved = { lastShift: { by: "o", day: 2, minutes: 30, stops: 3, at: 1 } };
    expect(noteLine({}, 2, "Lobby at 9:45 AM\nBring water")).toBe("Lobby at 9:45 AM");
    expect(noteLine(moved, 2, "Lobby at 9:45 AM")).toBe("");
    expect(noteLine(moved, 2, "Phones stay on the bus")).toBe("Phones stay on the bus");
    expect(noteLine(moved, 3, "Lobby at 9:45 AM")).toBe("Lobby at 9:45 AM");
  });
});

describe("the emergency number", () => {
  afterEach(() => setZoneLookup(null));
  const at = (zone: string | null) => {
    setZoneLookup(() => zone);
    return emergencyNumber(base({ days: [{ title: "", stops: [{ id: "s", time: "09:00", place: "x", note: "", coords: { lat: 1, lng: 1 } }] }] }), 0);
  };
  it("is shown only where 112 is answered, by where the trip is", () => {
    expect(at("Asia/Kolkata")).toBe("112");
    expect(at("Europe/Rome")).toBe("112");
    expect(at("Asia/Tokyo")).toBeNull();
    expect(at("America/New_York")).toBeNull();
    expect(at("Asia/Kathmandu")).toBeNull();
    expect(at(null)).toBeNull();
    expect(emergencyNumber(base(), 0)).toBeNull();
  });
});

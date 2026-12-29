import { afterEach, describe, expect, it } from "vitest";
import { emergencyNumbers } from "./emergency";
import { driverOf, idStand, lateWords, leadStand, meetingFor, noteLine, payStand, roomStand, ticketStand, tonight } from "./manage";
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
    const doc = (forMemberId?: string): TripDoc => ({ title: "Entry", code: "", createdAt: 1, visibility: "shared", file: { blobKey: "k", name: "n", mime: "", bytes: 1 }, category: "Tickets & Darshan", ...(forMemberId ? { forMemberId } : {}) }) as TripDoc;
    expect(ticketStand(base(), [], false)).toEqual({ text: "Nothing shared yet" });
    expect(ticketStand(base(), [], true)).toMatchObject({ pill: "To share" });
    expect(ticketStand(base(), [doc()], false)).toMatchObject({ pill: "Shared", tone: "good" });
    expect(ticketStand(base(), [doc("a")], false)).toEqual({ text: "2 people without one", pill: "2 missing", tone: "warn" });
    // A hotel voucher is not a ticket
    expect(ticketStand(base(), [{ ...doc(), category: "Hotels & Stays" }], false)).toEqual({ text: "Nothing shared yet" });
  });
  it("tickets: a booking number without a file counts, and a flight that only some have is said", () => {
    const doc = (id: string, x: Partial<TripDoc> = {}): TripDoc => ({ id, tripId: "t", title: id, stopId: null, day: null, code: "", details: "", createdAt: 1, createdBy: "o", visibility: "shared", file: { blobKey: "k", name: "n", mime: "", bytes: 1 }, category: "Tickets & Darshan", ...x }) as TripDoc;
    expect(ticketStand(base(), [doc("Entry", { file: null, code: "AB1" })], true)).toEqual({ text: "Everyone has theirs", pill: "Shared", tone: "good" });
    expect(ticketStand(base(), [doc("empty", { file: null })], false)).toEqual({ text: "Nothing shared yet" });
    const some = [doc("1", { title: "Flight", forMemberId: "a" }), doc("2", { title: "Flight", forMemberId: "b" }), doc("Bus pass")];
    expect(ticketStand(base(), some, false)).toEqual({ text: "Flight: 2 of 3 have one", pill: "1 without", tone: "warn" });
    expect(ticketStand(base(), [...some, doc("3", { title: "Flight", forMemberId: "c" })], false)).toMatchObject({ pill: "Shared", tone: "good" });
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

describe("where the group meets", () => {
  const S = (id: string, time: string, over = {}) => ({ id, time, place: id, note: "", ...over });
  const P = (id: string, leavesAt?: string) => ({ id, day: 1, name: id, coords: { lat: 1, lng: 1 }, by: "o", at: 1, ...(leavesAt ? { leavesAt } : {}) });
  const t = (points: ReturnType<typeof P>[]) => base({ startDate: "2026-12-28", days: [{ title: "", stops: [S("bus", "10:00"), S("darshan", "12:00"), S("back", "19:00")] }], meetingPoints: points } as Partial<Trip>);
  const bus = S("bus", "10:00") as never;
  const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
  it("this evening's point says nothing about the morning's bus", () => {
    const trip = t([P("Temple gate", "18:30")]);
    expect(meetingFor(trip, { stop: bus, here: false }, at(9))).toBeNull();
    expect(meetingFor(trip, { stop: bus, here: true }, at(10, 5))).toBeNull();
    // Inside the temple, before the bus back
    expect(meetingFor(trip, { stop: S("darshan", "12:00") as never, here: true }, at(17))?.name).toBe("Temple gate");
  });
  it("the one before the bus does, and one without a time holds all day", () => {
    expect(meetingFor(t([P("Hotel lobby", "09:45")]), { stop: bus, here: false }, at(9))?.name).toBe("Hotel lobby");
    expect(meetingFor(t([P("Car park")]), { stop: bus, here: false }, at(9))?.name).toBe("Car park");
    expect(meetingFor(t([P("Car park")]), null, at(9))).toBeNull();
  });
  it("says a whole hour as an hour", () => {
    expect([30, 60, 90].map(lateWords)).toEqual(["30 min", "1 hour", "1 h 30 min"]);
  });
});

describe("the emergency numbers", () => {
  afterEach(() => setZoneLookup(null));
  const on = (...places: [number, number][]) => emergencyNumbers(base({ days: [{ title: "", stops: places.map(([lat, lng], i) => ({ id: `${i}`, time: "09:00", place: "x", note: "", coords: { lat, lng } })) }] }), 0);
  const says = (list: { number: string; what: string }[]) => list.map((n) => `${n.number} ${n.what}`);
  const at = (zone: string | null) => {
    setZoneLookup(() => zone);
    return says(on([1, 1]));
  };
  it("say only what each one is sure to reach", () => {
    expect(at("Asia/Kolkata")).toEqual(["112 Emergency number", "108 Ambulance"]);
    expect(at("Europe/Berlin")).toEqual(["112 Ambulance, fire", "110 Police"]);
    expect(at("Europe/Zurich")).toEqual(["144 Ambulance", "117 Police", "118 Fire"]);
    expect(at("Europe/Rome")).toEqual(["112 Emergency number"]);
    expect(at("Europe/London")).toEqual(["112 Police, ambulance, fire"]);
    expect(at("America/New_York")).toEqual(["911 Police, ambulance, fire"]);
    expect(at("Asia/Tokyo")).toEqual(["119 Ambulance, fire", "110 Police"]);
    for (const zone of ["Africa/Windhoek", "America/Havana", null]) expect(at(zone)).toEqual([]);
    expect(emergencyNumbers(base(), 0)).toEqual([]);
  });
  it("with the app's own table of places: India's cities, and nothing where the country is not sure", async () => {
    const find = (await import("tz-lookup")) as unknown as { default: (lat: number, lng: number) => string };
    setZoneLookup((c) => find.default(c.lat, c.lng));
    const first = (...p: [number, number][]) => on(...p)[0]?.number ?? null;
    for (const [lat, lng] of [
      [13.63, 79.42],
      [18.94, 72.83],
      [31.62, 74.876],
      [22.57, 88.36],
      [30.74, 79.49],
      [26.8, 82.2],
    ] as [number, number][])
      expect(first([lat, lng])).toBe("112");
    // Benapole, Tamabil, Bhomra, Sajek and Khagrachhari in Bangladesh, Kartarpur in Pakistan, Kakarbhitta in Nepal, Samdrup Jongkhar in Bhutan
    for (const [lat, lng] of [
      [23.04, 88.897],
      [25.182, 92.02],
      [22.68, 88.9],
      [23.38, 92.29],
      [23.12, 91.98],
      [32.087, 75.017],
      [26.65, 88.16],
      [26.8, 91.5],
    ] as [number, number][])
      expect(first([lat, lng])).toBeNull();
    // A day from Kolkata into Bangladesh
    expect(first([22.57, 88.36], [23.17, 89.21])).toBeNull();
    // Basel, and Nice beside Monaco: 112 is answered on every side
    expect(says(on([47.55, 7.59]))).toEqual(["112 Emergency number"]);
    expect(says(on([43.7, 7.27]))).toEqual(["112 Emergency number"]);
    expect(on([46.69, 7.86])[0].number).toBe("144");
  });
});

describe("the Payments line on Manage (AGP-7, AGL-1)", () => {
  const people = ["a", "b", "c"].map((id, i) => ({ id, name: id, color: i, userId: null, role: "member" }) as unknown as Member);
  const say = (pay: object) => payStand({ ownerId: "o", agency: null, members: people, pay: { price: 1000, currency: "INR", paid: {}, ...pay } } as unknown as Trip, "2026-12-29", (n) => `₹${n}`);

  it("nothing to pay is not paid", () => {
    const own = Object.fromEntries(people.map((p) => [p.id, { price: 0, why: "Cancelled" }]));
    expect(say({ own })).toEqual({ text: "Nothing to pay" });
    expect(say({ own: { a: { price: 0, why: "" } }, paid: { b: 1000, c: 1000 } })).toMatchObject({ text: "2 of 2 paid", pill: "All paid" });
  });

  it("what one paid too much hides nobody's debt, and is said when nobody owes", () => {
    expect(say({ paid: { a: 2000, b: 1000 } })).toMatchObject({ text: "2 of 3 paid", pill: "₹1000 due" });
    expect(say({ paid: { a: 2000, b: 1000, c: 1000 } })).toMatchObject({ pill: "₹1000 to give back" });
  });
});

import { describe, expect, it } from "vitest";
import { canManage, feedbackOpen, feedbackSummary, groupPayReminder, guests, nowAndNext, payReminder, payState, placeInRoom, rollCallState, roomingText, roomsOf, stayState } from "./agency";
import type { Member, Stay, Trip } from "./types";

const m = (id: string, name: string, userId: string | null): Member => ({ id, name, color: "indigo", userId, role: "member" });
const AGENCY = { ownerId: "agent", name: "Shree Yatra Travels", phone: "+91 98220 00000" };
const trip = (over: Partial<Trip> = {}) =>
  ({
    name: "Kashi yatra",
    startDate: "2026-12-18",
    days: [{ title: "", stops: [] }, { title: "", stops: [] }, { title: "", stops: [] }],
    ownerId: "agent",
    agency: AGENCY,
    members: [m("m0", "Agency", "agent"), m("m1", "Asha Kulkarni", "u1"), m("m2", "Meera Joshi", null), m("m3", "Imran Shaikh", "u3"), m("m4", "Ravi Deshmukh", "u4")],
    ...over,
  }) as Trip;
const STAY: Stay = { id: "s1", hotel: "Hotel Ganges View", when: "2 nights", rooms: [{ id: "r1", no: "201", kind: "Twin", members: ["m1", "m4"] }, { id: "r2", no: "202", kind: "", members: [] }] };

describe("who may manage a client trip", () => {
  it("is the agency and its tour leaders, nobody else", () => {
    const t = trip({ agency: { ...AGENCY, leaders: ["u4"] } });
    expect(canManage(t, "agent")).toBe(true);
    expect(canManage(t, "u4")).toBe(true);
    expect(canManage(t, "u1")).toBe(false);
    expect(canManage(trip({ agency: null }), "agent")).toBe(false);
  });
});

describe("roll call", () => {
  it("lists who is here and who is missing, joined the app or not", () => {
    const s = rollCallState(trip({ rollCall: { label: "Hotel lobby", here: ["m1", "m2"], at: 1, by: "agent" } }));
    expect(s.here.map((x) => x.name)).toEqual(["Asha Kulkarni", "Meera Joshi"]);
    expect(s.missing.map((x) => x.name)).toEqual(["Imran Shaikh", "Ravi Deshmukh"]);
    expect(s.total).toBe(4);
  });

  it("has everyone missing before the first roll call", () => {
    expect(rollCallState(trip()).missing).toHaveLength(4);
  });
});

describe("rooming", () => {
  it("tells a traveller their room and who they share with", () => {
    const got = roomsOf(trip({ stays: [STAY] }), "m1");
    expect(got).toHaveLength(1);
    expect(got[0].room.no).toBe("201");
    expect(got[0].mates.map((x) => x.name)).toEqual(["Ravi Deshmukh"]);
    expect(roomsOf(trip({ stays: [STAY] }), "m2")).toEqual([]);
  });

  it("counts who still has no room", () => {
    const s = stayState(trip(), STAY);
    expect(s).toMatchObject({ placed: 2, total: 4 });
    expect(s.unplaced.map((x) => x.name)).toEqual(["Meera Joshi", "Imran Shaikh"]);
  });

  it("moves a traveller between rooms without leaving them in two", () => {
    const moved = placeInRoom([STAY], "s1", "m1", "r2");
    expect(moved[0].rooms.map((r) => r.members)).toEqual([["m4"], ["m1"]]);
    expect(placeInRoom(moved, "s1", "m1", null)[0].rooms.map((r) => r.members)).toEqual([["m4"], []]);
    // The stay passed in is left as it was
    expect(STAY.rooms[0].members).toEqual(["m1", "m4"]);
  });

  it("writes the list for the hotel, with the people still to place", () => {
    expect(roomingText(trip(), STAY)).toBe(
      ["Kashi yatra: rooming list for Hotel Ganges View, 2 nights", "4 guests, 1 rooms", "", "201 (Twin): Asha Kulkarni, Ravi Deshmukh", "", "No room yet: Meera Joshi, Imran Shaikh", "", "Shree Yatra Travels, +91 98220 00000"].join("\n"),
    );
  });
});

describe("payment tracking", () => {
  const pay = { price: 1_850_000, currency: "INR" as const, due: "2026-12-05", paid: { m1: 1_850_000, m2: 500_000, m3: 2_000_000 } };

  it("totals what is received and due, and sorts travellers by where they stand", () => {
    const before = payState(trip({ pay }), "2026-12-01");
    expect(before.received).toBe(1_850_000 + 500_000 + 2_000_000);
    expect(before.due).toBe(1_350_000 + 1_850_000);
    expect(before.full.map((r) => r.member.name)).toEqual(["Asha Kulkarni", "Imran Shaikh"]);
    expect(before.pending.map((r) => [r.member.name, r.owes])).toEqual([["Meera Joshi", 1_350_000], ["Ravi Deshmukh", 1_850_000]]);
    expect(before.overdue).toEqual([]);
  });

  it("marks unpaid travellers overdue once the due date has passed", () => {
    const after = payState(trip({ pay }), "2026-12-06");
    expect(after.overdue.map((r) => r.member.name)).toEqual(["Meera Joshi", "Ravi Deshmukh"]);
    expect(after.pending).toEqual([]);
    // On the due date itself nobody is overdue yet
    expect(payState(trip({ pay }), "2026-12-05").overdue).toEqual([]);
  });

  it("is empty until a price is set", () => {
    expect(payState(trip(), "2026-12-01")).toEqual({ received: 0, due: 0, overdue: [], pending: [], full: [] });
  });

  it("words a reminder with what is owed and what came in", () => {
    const row = payState(trip({ pay }), "2026-12-01").pending[0];
    const fmt = (n: number) => `Rs ${n / 100}`;
    expect(payReminder(trip({ pay }), row, fmt, "Dec 5")).toBe("Hi Meera, a reminder for Kashi yatra: Rs 13500 is still to be paid (Rs 5000 received so far), due Dec 5. Thank you!\n\nShree Yatra Travels, +91 98220 00000");
  });

  it("greets by the given name, not a title or the first of many names", () => {
    const fmt = (n: number) => `$${n / 100}`;
    const hi = (name: string) => payReminder(trip({ pay }), { member: m("x", name, null), paid: 0, owes: 145_000 }, fmt, null).split(",")[0];
    expect(hi("Dr. Henry Whitfield")).toBe("Hi Henry");
    expect(hi("Nik Muhammad Faiz Hakimi bin Nik Abdul Rahman")).toBe("Hi Nik Muhammad Faiz Hakimi");
    expect(hi("Oliver Bennett")).toBe("Hi Oliver");
  });

  it("writes a group reminder that names nobody and no amount", () => {
    const text = groupPayReminder(trip({ pay }), "Dec 5");
    expect(text).toBe("Hi all, a reminder for Kashi yatra: the trip payment is due in full by Dec 5. If you have already paid, thank you, and please ignore this. If you are not sure what is left to pay, message us and we will tell you.\n\nShree Yatra Travels, +91 98220 00000");
    for (const person of trip().members) expect(text).not.toContain(person.name.split(" ")[0]);
    // No amount: the only digits are the due date and the agency's own number
    expect(text.replace("Dec 5", "").replace("+91 98220 00000", "")).not.toMatch(/\d/);
    expect(groupPayReminder(trip({ pay, agency: null }), null, "shree@upi")).toBe("Hi all, a reminder for Kashi yatra: the trip payment is still open for some of you. If you have already paid, thank you, and please ignore this. If you are not sure what is left to pay, message us and we will tell you.\n\nPay by UPI: shree@upi");
  });
});

describe("feedback", () => {
  const f = (overall: number, stay: number, food: number, leader: number, text = "", at = 1) => ({ overall, stay, food, leader, text, at });

  it("averages each question over the people who rated it", () => {
    const s = feedbackSummary(trip({ feedback: { m1: f(5, 4, 0, 5, "Lovely trip", 2), m3: f(4, 4, 4, 5, " ", 1) } }));
    expect(s.answered).toBe(2);
    // Three travellers have joined the app and could answer
    expect(s.total).toBe(3);
    expect(s.avg).toEqual({ overall: 4.5, stay: 4, food: 4, leader: 5 });
    expect(s.comments).toEqual([{ member: expect.objectContaining({ name: "Asha Kulkarni" }), text: "Lovely trip", stars: 5, at: 2 }]);
  });

  it("has zeros when nobody has answered", () => {
    expect(feedbackSummary(trip()).avg).toEqual({ overall: 0, stay: 0, food: 0, leader: 0 });
  });

  it("asks on the last day and for two weeks after, on agency trips only", () => {
    const t = trip();
    expect(feedbackOpen(t, new Date("2026-12-19T10:00:00"))).toBe(false);
    expect(feedbackOpen(t, new Date("2026-12-20T10:00:00"))).toBe(true);
    expect(feedbackOpen(t, new Date("2027-01-03T10:00:00"))).toBe(true);
    expect(feedbackOpen(t, new Date("2027-01-05T10:00:00"))).toBe(false);
    expect(feedbackOpen(trip({ agency: null }), new Date("2026-12-20T10:00:00"))).toBe(false);
  });
});

describe("the leader's day", () => {
  const stops = [{ time: "08:30", place: "Breakfast" }, { time: "06:00", place: "Boat ride" }, { time: "11:00", place: "Temple" }];

  it("finds what is on now and what comes next", () => {
    expect(nowAndNext(stops, "07:15")).toEqual({ now: { time: "06:00", place: "Boat ride" }, next: { time: "08:30", place: "Breakfast" } });
    expect(nowAndNext(stops, "05:00")).toEqual({ now: null, next: { time: "06:00", place: "Boat ride" } });
    expect(nowAndNext(stops, "23:00")).toEqual({ now: { time: "11:00", place: "Temple" }, next: null });
  });
});

describe("guests", () => {
  it("leaves the tour leaders out of the count, payments and feedback", () => {
    const t = trip({
      agency: { ...AGENCY, leaders: ["u-lead"] },
      members: [{ ...m("m0", "Shree Yatra Travels", "agent"), role: "owner" }, m("m1", "Asha Lead", "u-lead"), m("m2", "Sunita Kale", "u2"), m("m3", "Vikram Nair", null)],
      pay: { price: 100000, currency: "INR", due: null, paid: { m2: 100000 } },
      feedback: { m1: { overall: 5, stay: 5, food: 5, leader: 5, text: "", at: 1 }, m2: { overall: 4, stay: 4, food: 4, leader: 4, text: "", at: 2 } },
    });
    expect(guests(t).map((x) => x.id)).toEqual(["m2", "m3"]);
    expect(rollCallState(t).total).toBe(2);
    const p = payState(t, "2026-12-10");
    expect(p.due).toBe(100000);
    expect(p.full.map((r) => r.member.id)).toEqual(["m2"]);
    // Only travellers who are in the app can answer
    expect(feedbackSummary(t).total).toBe(1);
    expect(feedbackSummary(t).answered).toBe(1);
    expect(feedbackSummary(t).avg.overall).toBe(4);
  });
});

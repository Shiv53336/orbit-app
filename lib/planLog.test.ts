import { afterEach, describe, expect, it } from "vitest";
import { activityFor, daysWords, inBatches, unreadOf } from "./activity";
import { asksOn } from "./activityFaces";
import { addAlert, KEEP_MS, sendAlerts, type Alert } from "./alertQueue";
import { runBack } from "./backButton";
import { applyChange } from "./merge";
import { buildPush } from "./notify";
import { netChanges, planChanges, planLogAfter, planWords, PLAN_LOG_MAX } from "./planLog";
import { noteWhoIsIn } from "./joinedSeen";
import type { Booking, Day, Payment, Photo, PlanChange, Stop, Trip, TripDoc } from "./types";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const S = (id: string, time = "09:00", more: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...more });
const D = (...stops: Stop[]): Day => ({ title: "", stops });
const trip = (more: Partial<Trip> = {}): Trip =>
  ({
    id: "t1",
    name: "Goa",
    startDate: "2026-12-05",
    days: [D(S("fort"), S("beach", "11:00")), D(S("market"))],
    ownerId: "u1",
    memberUserIds: ["u1", "u2"],
    members: [
      { id: "m1", name: "Asha K", color: "rose", userId: "u1", role: "owner" },
      { id: "m2", name: "Ravi P", color: "sky", userId: "u2", role: "member" },
    ],
    joinRequests: [],
    ...more,
  }) as unknown as Trip;
const none = { expenses: [], docs: [], photos: [], bookings: [] };
const C = (o: Partial<PlanChange>): PlanChange => ({ id: "c", by: "u2", at: NOW - 1000, what: "added", stop: "s", place: "Lunch", day: 1, ...o });
const time = (t: string) => t;

describe("the log of changes to the plan", () => {
  it("sees stops that came, went, moved and got another time or name, and nothing else", () => {
    const before = trip().days;
    const after = [D(S("beach", "12:30"), S("lunch", "13:00")), D(S("market", "09:00", { place: "Night market", note: "cash only", done: true }), S("fort"))];
    expect(planChanges(before, after).map((c) => [c.what, c.stop, c.day])).toEqual([
      ["time", "beach", 1],
      ["added", "lunch", 1],
      ["renamed", "market", 2],
      ["moved", "fort", 2],
    ]);
    expect(planChanges(before, [D(S("fort", "09:00", { done: true, note: "x" }), S("beach", "11:00")), before[1]])).toEqual([]);
  });

  it("is only written when there is someone to tell and something to say", () => {
    const days = [D(S("fort"), S("beach", "11:00"), S("lunch")), trip().days[1]];
    expect(planLogAfter(trip({ memberUserIds: ["u1"] }), { days }, "u1", NOW)).toBeUndefined();
    expect(planLogAfter(trip(), { days: trip().days }, "u1", NOW)).toBeUndefined();
    expect(planLogAfter(trip(), { days, lastShift: { by: "u1", day: 1, minutes: 30, stops: 2, at: NOW } }, "u1", NOW)).toBeUndefined();
    expect(planLogAfter(trip(), { days }, "u1", NOW)).toMatchObject([{ what: "added", stop: "lunch", by: "u1", at: NOW }]);
    expect(planLogAfter(trip(), { startDate: "2026-12-08" }, "u1", NOW)).toMatchObject([{ what: "dates" }]);
  });

  it("says a whole import in one line, and never grows for ever", () => {
    const many = [D(...Array.from({ length: 30 }, (_, i) => S(`n${i}`))), D()];
    const log = planLogAfter(trip({ days: [D(), D()] }), { days: many }, "u1", NOW)!;
    expect(log).toHaveLength(1);
    expect(planWords(log, time)).toBe("changed 30 stops on day 1");
    const old = Array.from({ length: 60 }, (_, i) => C({ id: `o${i}`, at: NOW - i * 1000 }));
    expect(planLogAfter(trip({ planLog: [...old, C({ id: "ancient", at: NOW - 8 * 86_400_000 })] }), { days: [D(S("fort")), trip().days[1]] }, "u1", NOW)).toHaveLength(PLAN_LOG_MAX);
  });

  it("puts it in words, without what was undone again", () => {
    expect(planWords([C({})], time)).toBe("added Lunch to day 1");
    expect(planWords([C({ what: "time", time: "13:15" })], time)).toBe("moved Lunch to 13:15");
    expect(planWords([C({ what: "removed" })], time)).toBe("took Lunch off day 1");
    expect(planWords([C({}), C({ id: "d", what: "removed", at: NOW })], time)).toBeNull();
    expect(netChanges([C({}), C({ id: "d", what: "time", time: "14:00", at: NOW })])).toMatchObject([{ what: "added" }]);
    expect(planWords([C({}), C({ id: "d", stop: "s2", place: "Tea" })], time)).toBe("added 2 stops to day 1");
    expect(planWords([C({}), C({ id: "d", stop: "s2", place: "Tea", day: 2, what: "moved" })], time)).toBe("changed 2 stops in the plan");
  });

  it("keeps both people's lines when they save at the same moment", () => {
    const before = trip({ planLog: [] });
    const at = Date.now();
    const out = applyChange({ before: { planLog: [] }, after: { planLog: [C({ id: "b", at: at + 1 })] } }, { ...before, planLog: [C({ id: "a", at })] });
    expect((out as Partial<Trip>).planLog?.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("Notifications", () => {
  const titles = (t: Trip, uid = "u1", data: object = {}, seen = 0, joined = {}) => activityFor(t, uid, { ...none, ...data }, NOW, seen, joined).map((i) => i.title);

  it("tells the others about the plan, not the person who changed it", () => {
    const t = trip({ planLog: [C({ what: "removed", place: "Fort", day: 2 })] });
    expect(titles(t)).toEqual(["Ravi took Fort off day 2"]);
    expect(titles(t, "u2")).toEqual([]);
  });

  it("has the agency's updates, who joined and settled debts", () => {
    const t = trip({ updates: [{ id: "u", kind: "time", text: "Bus at 8:30", by: "u2", at: NOW - 5 }] } as unknown as Partial<Trip>);
    expect(titles(t)).toEqual(["Change of time: Bus at 8:30"]);
    expect(titles(trip(), "u1", {}, 0, { u2: NOW - 100 })).toEqual(["Ravi joined the trip"]);
    expect(titles(trip(), "u1", {}, 0, { u2: 0 })).toEqual([]);
    const pay = { id: "p", from: "m2", to: "m1", amountPaise: 50000, createdBy: "u2", createdAt: NOW - 5 } as Payment;
    expect(titles(trip(), "u1", { payments: [pay] })).toEqual(["Ravi paid you ₹500"]);
    expect(titles(trip(), "u2", { payments: [pay] })).toEqual([]);
  });

  it("an urgent booking: for whoever can book it, until the trip is over, and never new to who added it", () => {
    const b = { id: "b", title: "Boat", tag: "Urgent", booked: false, createdAt: NOW - 10, createdBy: "u1" } as Booking;
    const mine = activityFor(trip(), "u1", { ...none, bookings: [b] }, NOW);
    expect(mine).toHaveLength(1);
    expect(unreadOf(mine, 0)).toBe(0);
    expect(unreadOf(activityFor(trip(), "u2", { ...none, bookings: [b] }, NOW), 0)).toBe(1);
    expect(titles(trip({ startDate: "2026-11-01" }), "u2", { bookings: [b] })).toEqual([]);
    const client = trip({ agency: { ownerId: "u1", name: "Sahyadri Tours" } } as unknown as Partial<Trip>);
    expect(titles(client, "u2", { bookings: [b] })).toEqual([]);
    expect(titles(client, "u1", { bookings: [b] })).toEqual(["Boat is urgent"]);
  });

  it("files that came together are one line; a photo added after the last look is one new photo", () => {
    const docs = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, title: `Ticket ${i}`, createdBy: "u2", createdAt: NOW - 1000 + i, visibility: "shared" }) as TripDoc);
    expect(titles(trip(), "u1", { docs })).toEqual(["Ravi added 12 files"]);
    const photos = [1, 2, 3].map((i) => ({ id: `p${i}`, uploaderMemberId: "m2", day: i === 3 ? 9 : 1, uploadedAt: NOW - (i === 3 ? 10 : 5000 + i) }) as Photo);
    const items = activityFor(trip(), "u1", { ...none, photos }, NOW, NOW - 1000);
    expect(items.map((i) => i.title)).toEqual(["Ravi added 1 photo", "Ravi added 2 photos"]);
    expect(unreadOf(items, NOW - 1000)).toBe(1);
    expect(activityFor(trip(), "u1", { ...none, photos }, NOW)[0].sub).toBe("Days 1 and 9 · Goa");
  });

  it("batches and days", () => {
    expect(inBatches([1, 2, 3, 100], (x) => x, 0, 50)).toEqual([[1, 2, 3], [100]]);
    expect(daysWords([3, 1, 2, 9])).toBe("Days 1–3 and 9");
    expect(daysWords([1, 2])).toBe("Days 1 and 2");
    expect(daysWords([4])).toBe("Day 4");
  });

  it("a request to join a trip that is far off is there too, once", () => {
    const far = trip({ id: "far", name: "Leh", joinRequests: [{ userId: "u9", name: "Meera", email: null, requestedAt: NOW }] } as Partial<Trip>);
    expect(asksOn([trip(), far], [trip()], "u1", NOW).map((a) => a.title)).toEqual(["Meera wants to join Leh"]);
    expect(asksOn([far], [far], "u1", NOW)).toEqual([]);
  });
});

describe("alerts for the others", () => {
  it("a change of plan goes to everyone else, in the same words", () => {
    const t = trip({ planLog: [C({ by: "u1" })] });
    expect(buildPush("plan", t, "u1", NOW)).toMatchObject({ title: "Goa", body: "Asha added Lunch to day 1", tab: "itinerary", to: ["u2"] });
    expect(buildPush("plan", t, "u2", NOW)).toBeNull();
  });

  it("what waited for a signal is still told, for a day", () => {
    const e = { title: "Dinner", createdBy: "u1", createdAt: NOW - 3 * 3_600_000 };
    expect(buildPush("expense", trip(), "u1", NOW, e)).toBeNull();
    expect(buildPush("expense", trip(), "u1", NOW, e, 1, true)?.body).toBe("Asha added an expense: Dinner");
    expect(buildPush("expense", trip(), "u1", NOW, { ...e, createdAt: NOW - 25 * 3_600_000 }, 1, true)).toBeNull();
  });

  it("is kept until the server could be asked, and dropped after a day", async () => {
    const list = addAlert([], { tripId: "t1", kind: "expense", id: "e1" }, NOW);
    const off = await sendAlerts(list, NOW + 1000, async () => "later");
    expect(off.left).toEqual(list);
    expect(off.next).toBe(NOW + 61_000);
    const asked: [Alert, boolean][] = [];
    const on = await sendAlerts(off.left, NOW + 600_000, async (a, waited) => (asked.push([a, waited]), "done"));
    expect(on).toEqual({ left: [], next: null });
    expect(asked[0][1]).toBe(true);
    expect((await sendAlerts(list, NOW + KEEP_MS + 1, async () => "later")).left).toEqual([]);
  });

  it("ten changes to a plan are one alert, once they have stopped", async () => {
    let list: Alert[] = [];
    for (let i = 0; i < 10; i++) list = addAlert(list, { tripId: "t1", kind: "plan" }, NOW + i * 10_000);
    expect(list).toHaveLength(1);
    let asked = 0;
    const ask = async () => (asked++, "done" as const);
    const early = await sendAlerts(list, NOW + 100_000, ask);
    expect([asked, early.next]).toEqual([0, NOW + 180_000]);
    await sendAlerts(early.left, NOW + 180_000, ask);
    expect(asked).toBe(1);
  });
});

it("a day added at the start is a change of dates, not of every stop", () => {
  const t = trip();
  const log = planLogAfter(t, { startDate: "2026-12-04", days: [D(), ...t.days] }, "u1", NOW)!;
  expect(log.map((c) => c.what)).toEqual(["dates"]);
  // One that was moved in the same save is still said
  expect(planChanges(t.days, [D(S("fort")), D(S("beach", "11:00")), D(S("market"))], 1).map((c) => [c.what, c.stop, c.day])).toEqual([["moved", "fort", 1]]);
});

describe("who this phone has seen on a trip", () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown; localStorage?: unknown };
  const was = { window: g.window, localStorage: g.localStorage };
  afterEach(() => Object.assign(g, was));
  it("nobody joined on the first look; whoever comes later did", () => {
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    Object.assign(g, { window: { localStorage: ls, dispatchEvent: () => true }, localStorage: ls });
    expect(noteWhoIsIn(trip(), NOW)).toEqual({ u1: 0, u2: 0 });
    expect(noteWhoIsIn(trip({ memberUserIds: ["u1", "u2", "u3"] }), NOW + 5)).toEqual({ u1: 0, u2: 0, u3: NOW + 5 });
    expect(noteWhoIsIn(trip({ memberUserIds: ["u1", "u2", "u3"] }), NOW + 9)).toEqual({ u1: 0, u2: 0, u3: NOW + 5 });
  });
});

it("Back does nothing by itself where no screen has asked for it", () => expect(runBack()).toBe(false));

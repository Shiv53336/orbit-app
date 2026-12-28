import { describe, expect, it } from "vitest";
import { addShift, atRisk, closingAlert, delayOutcome, lateOn, latestSafeExit, liveDelay } from "./cutoff";
import { dayRoute, fmtDrive, legBetween, parseLatLng } from "./geo";
import { migrateDB, migrateDoc, migrateExpense } from "./migrate";
import { computeLedger, expenseShares, splitLabel } from "./money";
import { stopForPhoto } from "./photos";
import type { Expense, Member, Stop, Trip, TripDoc } from "./types";

const stop = (id: string, time: string, extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });

describe("cutoff guard", () => {
  // Day 1 of the South India circuit: leave 04:00, Srisailam darshan exit by 14:00
  const day1 = [
    stop("depart", "04:00", { done: true }),
    stop("mannanur", "06:45"),
    stop("srisailam", "09:30", { closesAt: "14:00" }),
    stop("mahanandi", "17:30", { closesAt: "19:30" }),
  ];

  it("latest safe exit = first remaining stop + the least time to spare once everyone is done there", () => {
    // remaining starts at 06:45; mahanandi closes 120 min after it is reached, and an hour of that is the visit
    expect(latestSafeExit(day1)).toMatchObject({ minutes: 7 * 60 + 45, bottleneck: { id: "mahanandi" } });
    expect(latestSafeExit([stop("a", "08:00")])).toBeNull();
    // Too short a visit as planned: the plan's own time, never one before it
    expect(latestSafeExit([stop("a", "08:00"), stop("b", "10:00", { closesAt: "10:30" })])).toMatchObject({ minutes: 8 * 60 });
  });

  it("warns by the same rule as Edit stop: there, and done, before it closes", () => {
    const sarnath = [stop("lunch", "13:00"), stop("sarnath", "15:30", { closesAt: "17:00" })];
    const at = (delay: number, stops = sarnath) => delayOutcome(stops, delay, null).checks[0];
    expect([at(30), at(60), at(90), at(91)].map((c) => [atRisk(c), c.buffer < 0])).toEqual([[false, false], [true, false], [true, false], [true, true]]);
    // The organiser's own length of the visit counts, not the usual hour
    expect(atRisk(at(60, [sarnath[0], { ...sarnath[1], stayMin: 30 }]))).toBe(false);
  });

  it("marks a closing time on the plan when there is no time to be done, or half an hour left", () => {
    const s = { time: "15:30", closesAt: "17:00" };
    expect([closingAlert(s, null), closingAlert({ ...s, time: "16:00" }, null), closingAlert({ ...s, time: "16:15" }, null)]).toEqual([false, false, true]);
    expect([closingAlert(s, 15 * 60), closingAlert(s, 16 * 60 + 20), closingAlert(s, 16 * 60 + 40), closingAlert({ ...s, done: true }, 16 * 60 + 40)]).toEqual([false, false, true, false]);
  });

  it("adds up the times a day was moved", () => {
    const first = addShift({}, { by: "u", day: 2, minutes: 30, stops: 3, at: 1 });
    expect(first).toEqual({ by: "u", day: 2, minutes: 30, stops: 3, at: 1 });
    const second = addShift({ lastShift: first }, { by: "v", day: 2, minutes: 15, stops: 2, at: 2 });
    expect([lateOn({ lastShift: first }, 2), lateOn({ lastShift: second }, 2), lateOn({ lastShift: second }, 3)]).toEqual([30, 45, 0]);
    expect(addShift({ lastShift: second }, { by: "u", day: 3, minutes: 15, stops: 2, at: 3 }).total).toBeUndefined();
  });

  it("grades delays green → amber → red", () => {
    expect(delayOutcome(day1, 30, 2).level).toBe("green");
    expect(delayOutcome(day1, 60, 2).level).toBe("green");
    expect(delayOutcome(day1, 100, 2)).toMatchObject({ level: "amber", title: "Tight at mahanandi" });
    const red = delayOutcome(day1, 150, 2);
    expect(red.level).toBe("red");
    expect(red.detail).toContain("Move it to Day 2");
    expect(red.last).toMatchObject({ stop: { id: "mahanandi" }, eta: 17 * 60 + 30 + 150 });
  });

  it("knows how late the group is right now", () => {
    expect(liveDelay(day1, 7 * 60 + 30)).toBe(45); // 07:30, Mannanur planned 06:45
    expect(liveDelay(day1, 6 * 60)).toBe(0);
  });
});

describe("route legs", () => {
  const hyd = stop("hyd", "04:00", { coords: { lat: 17.385, lng: 78.4867 } });
  const srisailam = stop("srisailam", "09:30", { coords: { lat: 16.0733, lng: 78.8687 } });

  it("typed drives win over estimates", () => {
    expect(legBetween({ ...hyd, legOverride: { km: 210, minutes: 290 } }, srisailam)).toEqual({ km: 210, minutes: 290, estimated: false });
  });

  it("a typed drive goes stale when a stop is inserted before its target", () => {
    const typed = { ...hyd, legOverride: { km: 210, minutes: 290, toStopId: "srisailam" } };
    expect(legBetween(typed, srisailam)?.estimated).toBe(false);
    expect(legBetween(typed, { ...srisailam, id: "coffee" })?.estimated).toBe(true);
  });

  it("estimates from coordinates when nothing is typed", () => {
    const leg = legBetween(hyd, srisailam)!;
    expect(leg.estimated).toBe(true);
    expect(leg.km).toBeGreaterThan(180);
    expect(leg.km).toBeLessThan(220);
    expect(legBetween(stop("a", "08:00"), srisailam)).toBeNull();
  });

  it("sums a day and formats it", () => {
    const r = dayRoute([{ ...hyd, legOverride: { km: 210, minutes: 290 } }, { ...srisailam, legOverride: { km: 115, minutes: 230 } }, stop("x", "18:00")]);
    expect(r).toMatchObject({ km: 325, minutes: 520, estimated: false, known: true });
    expect(fmtDrive(520)).toBe("8h 40m");
    expect(fmtDrive(55)).toBe("55m");
  });

  it("parses pasted coordinates", () => {
    expect(parseLatLng("17.385, 78.4867")).toEqual({ lat: 17.385, lng: 78.4867 });
    expect(parseLatLng("Srisailam")).toBeNull();
  });
});

describe("photo → stop", () => {
  const trip = {
    days: [
      { title: "Day 1", stops: [stop("srisailam", "09:30", { coords: { lat: 16.0733, lng: 78.8687 } }), stop("mahanandi", "17:30", { coords: { lat: 15.4712, lng: 78.6345 } })] },
    ],
  } as Pick<Trip, "days">;
  const at = (hh: number, mm: number) => new Date(2027, 0, 23, hh, mm).getTime();

  it("GPS picks the nearest stop", () => {
    expect(stopForPhoto(trip, 1, at(10, 0), { lat: 15.48, lng: 78.63 })).toBe("mahanandi");
  });
  it("otherwise the stop that had started", () => {
    expect(stopForPhoto(trip, 1, at(12, 15), null)).toBe("srisailam");
    expect(stopForPhoto(trip, 1, at(18, 0), null)).toBe("mahanandi");
    expect(stopForPhoto(trip, 1, at(7, 0), null)).toBe("srisailam");
  });
});

describe("exact splits", () => {
  const members: Member[] = ["shiv", "aarav", "priya"].map((id) => ({ id, name: id, color: "indigo", userId: id, role: "member" }));
  const base: Expense = { id: "e", tripId: "t", title: "Puja", amountPaise: 150000, category: "Tickets", paidBy: "shiv", splitAmong: [], day: 2, createdAt: 0, createdBy: "shiv" };

  it("uses the typed amounts", () => {
    const e: Expense = { ...base, splitMode: "exact", exactShares: { shiv: 50000, priya: 100000 } };
    expect(expenseShares(e, members)).toEqual({ shiv: 50000, priya: 100000 });
    expect(splitLabel(e, members).kind).toBe("exact");
    const l = computeLedger(members, [e], []);
    expect(l.balances).toEqual({ shiv: 100000, aarav: 0, priya: -100000 });
    expect(l.transfers).toEqual([{ from: "priya", to: "shiv", amountPaise: 100000 }]);
  });

  it("subset equal splits are labelled", () => {
    expect(splitLabel({ ...base, splitAmong: ["shiv", "aarav"] }, members)).toEqual({ kind: "subset", text: "2 of 3" });
    expect(splitLabel({ ...base, splitAmong: ["shiv", "aarav", "priya"] }, members).text).toBe("Split 3 ways");
  });
});

describe("v1 → v2 migration", () => {
  const trip = {
    id: "t1",
    name: "Himachal",
    code: "ORB-HIM42",
    startDate: "2026-12-01",
    theme: "sunset",
    ownerId: "u",
    memberUserIds: ["u"],
    members: [],
    createdAt: 0,
    updatedAt: 0,
    days: [{ title: "Day 1", stops: [{ id: "s1", time: "09:00", place: "Atal Tunnel", note: "", docId: "d1" }] }],
  } as unknown as Trip;
  const v1doc = { id: "d1", tripId: "t1", title: "ILP", type: "Permit / ID", day: 3, code: "ILP-1", details: "", file: null, createdAt: 0, createdBy: "u" } as unknown as TripDoc;

  it("moves the stop link onto the doc and picks a category", () => {
    expect(migrateDoc(v1doc, trip)).toMatchObject({ category: "Personal IDs", visibility: "shared", stopId: "s1", day: 1 });
  });

  it("keeps a document filed under Other", () => {
    const other = { ...v1doc, category: "Other", visibility: "shared", stopId: null, day: null } as unknown as TripDoc;
    expect(migrateDoc(other, trip)).toBe(other);
  });

  it("maps old expense categories", () => {
    expect(migrateExpense({ category: "Transport" } as unknown as Expense).category).toBe("Car/Parking");
    expect(migrateExpense({ category: "Activities" } as unknown as Expense).category).toBe("Tickets");
    const food = { category: "Food" } as Expense;
    expect(migrateExpense(food)).toBe(food);
  });

  it("upgrades a whole DB once", () => {
    const db = { version: 1, trips: { t1: trip }, items: { t1: { docs: { d1: v1doc } } } };
    const v2 = migrateDB(db);
    expect(v2.version).toBe(2);
    expect(v2.trips.t1.badge).toEqual({ kind: "icon", icon: "compass", color: "amber" });
    expect("docId" in v2.trips.t1.days[0].stops[0]).toBe(false);
    expect(v2.items.t1.docs?.d1.stopId).toBe("s1");
    expect(migrateDB(v2)).toBe(v2);
  });
});

describe("running late: shift the day", () => {
  const day = [
    stop("depart", "07:00", { done: true }),
    stop("lunch", "11:00"),
    stop("temple", "13:30", { closesAt: "18:00" }),
    stop("falls", "16:30", { closesAt: "17:30" }),
    stop("hotel", "19:00"),
  ];

  it("moves every remaining stop by the delay", async () => {
    const { shiftPlan } = await import("./cutoff");
    const p = shiftPlan(day, 40, [], 3);
    expect(p.kept.map((k) => k.eta)).toEqual([11 * 60 + 40, 14 * 60 + 10, 17 * 60 + 10, 19 * 60 + 40]);
    expect(p.outcome.level).toBe("amber"); // the falls with 20 minutes to spare
  });

  it("wins back time with fixes before a stop", async () => {
    const { shiftPlan } = await import("./cutoff");
    const p = shiftPlan(day, 90, [{ kind: "skip", stopId: "lunch", minutes: 150 }], 3);
    expect(p.skipped.map((s) => s.id)).toEqual(["lunch"]);
    expect(p.kept[0]).toMatchObject({ stop: { id: "temple" }, eta: 13 * 60 + 30 });
    const moved = shiftPlan(day, 90, [{ kind: "move", stopId: "falls", toDay: 3, minutes: 150 }], 3);
    expect(moved.moved).toEqual([{ stop: expect.objectContaining({ id: "falls" }), toDay: 3 }]);
    expect(moved.outcome.level).toBe("green");
  });

  it("suggests moving a stop that would be missed, and freeing time before it", async () => {
    const { ruleSuggestions } = await import("./cutoff");
    const s = ruleSuggestions(day, 90, 3);
    expect(s[0]).toMatchObject({ kind: "move", stopId: "falls", toDay: 3 });
    expect(s.some((x) => x.kind === "skip" && x.stopId === "lunch")).toBe(true);
    expect(ruleSuggestions(day, 0, 3)).toEqual([]);
  });

  it("helps the stop that has it worst first, then the others", async () => {
    const { ruleSuggestions } = await import("./cutoff");
    // 90 minutes late: half an hour is left at the temple, and Sarnath closes as the group gets there
    const two = [stop("temple", "09:00", { closesAt: "11:00" }), stop("lunch", "13:00"), stop("sarnath", "15:30", { closesAt: "17:00" })];
    expect(ruleSuggestions(two, 90, 3).map((x) => x.id)).toEqual(["skip-lunch", "move-sarnath", "move-temple"]);
    expect(ruleSuggestions(two, 60, 3).map((x) => x.id)).toEqual(["skip-lunch", "move-sarnath"]);
  });
});

import { describe, expect, it } from "vitest";
import { encodePolyline, roadKey, routerFrom } from "../roads";
import type { Stop } from "../types";
import type { HttpResult, PoliteHttp } from "./http";
import { MAX_MOVABLE, checkDay, dayInput, dayTiming, span, spanWords, type TimingLeg, type TimingStop } from "./timing";

/** The mock-up's day: Day 3, Jaipur, 36 people by coach. */
const JAIPUR: TimingStop[] = [
  { id: "amber", name: "Amber Fort", time: "09:00", stayMin: 120 },
  { id: "palace", name: "City Palace", time: "11:10", stayMin: 90 },
  { id: "jal", name: "Jal Mahal photo stop", time: "12:45", stayMin: 20 },
  { id: "lunch", name: "Lunch near Hawa Mahal", time: "13:30", fixed: true },
];
const drives = (...minutes: (number | null)[]): TimingLeg[] => minutes.map((m) => ({ minutes: m, kind: "drive" }));
const JAIPUR_LEGS = drives(35, 30, 25);

/** Seconds between every pair, from minutes; the diagonal is 0. */
const matrix = (rows: number[][]) => rows.map((r) => r.map((m) => m * 60));
// amber, palace, jal, lunch. Jal Mahal is on the road in from Amber Fort.
const JAIPUR_MATRIX = matrix([
  [0, 35, 15, 40],
  [35, 0, 30, 15],
  [15, 20, 0, 25],
  [40, 15, 25, 0],
]);

describe("how long things take, in words", () => {
  it("short and spelled out", () => {
    expect([span(35), span(60), span(90), span(0)]).toEqual(["35 min", "1 h", "1 h 30 min", "0 min"]);
    expect([spanWords(50), spanWords(1), spanWords(60), spanWords(80), spanWords(120)]).toEqual(["50 minutes", "1 minute", "1 hour", "1 hour 20 minutes", "2 hours"]);
  });
});

describe("does the day fit", () => {
  const t = checkDay(JAIPUR, JAIPUR_LEGS);

  it("says how late the group reaches each stop", () => {
    expect(t.stops.map((s) => [s.id, s.lateMin, s.lateText])).toEqual([
      ["amber", 0, null],
      ["palace", 25, "25 min late"],
      ["jal", 50, "50 min late"],
      ["lunch", 50, "50 min late"],
    ]);
    expect(t.stops.map((s) => s.arriveText)).toEqual(["9:00 AM", "11:35 AM", "1:35 PM", "2:20 PM"]);
  });

  it("says which legs are longer than the plan allows, and by how much", () => {
    expect(t.legs.map((l) => [l.travelMin, l.allowedMin, l.overMin, l.tooLong])).toEqual([
      [35, 10, 25, true],
      [30, 5, 25, true],
      [25, 25, 0, false],
    ]);
    expect(t.legs.map((l) => l.text)).toEqual(["35 min by road. You allowed 10 min.", "30 min by road. You allowed 5 min.", "25 min by road"]);
    expect(t.tooLongLegs).toBe(2);
  });

  it("says how far the whole day runs over", () => {
    expect(t.overMin).toBe(50);
    expect(t.headline).toBe("This day runs 50 minutes over");
    expect(t.detail).toBe("Two drives are longer than the plan allows.");
  });

  it("shows clock times the way it is told to (24-hour)", () => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const t24 = checkDay(JAIPUR, JAIPUR_LEGS, { fmtClock: (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}` });
    expect(t24.stops.map((s) => s.arriveText)).toEqual(["09:00", "11:35", "13:35", "14:20"]);
  });

  it("a day that fits says nothing", () => {
    const fits = checkDay(JAIPUR, drives(10, 5, 25));
    expect([fits.overMin, fits.headline, fits.detail, fits.tooLongLegs]).toEqual([0, null, null, 0]);
    expect(fits.stops.every((s) => s.lateText === null)).toBe(true);
    expect(fits.legs.map((l) => l.text)).toEqual(["10 min by road", "5 min by road", "25 min by road"]);
  });

  it("a few minutes are not worth a warning", () => {
    const close = checkDay(JAIPUR, drives(14, 5, 25));
    expect(close.legs[0]).toMatchObject({ overMin: 4, tooLong: false, text: "14 min by road" });
    expect(close.headline).toBeNull();
  });

  it("one long leg, and hours in the headline", () => {
    const late = checkDay(JAIPUR, drives(100, 5, 25));
    expect(late.detail).toBe("One drive is longer than the plan allows.");
    expect(late.headline).toBe("This day runs 1 hour 30 minutes over");
    expect(late.stops[1].lateText).toBe("1 h 30 min late");
  });

  it("names the stop when the group is late on the way but the day still ends on time", () => {
    const stops: TimingStop[] = [
      { id: "a", name: "Hotel", time: "09:00", stayMin: 0 },
      { id: "b", name: "Fort", time: "09:30", stayMin: 30 },
      { id: "c", name: "Dinner", time: "19:00" },
    ];
    const t2 = checkDay(stops, drives(50, 30));
    expect(t2.overMin).toBe(0);
    expect(t2.worstLateMin).toBe(20);
    expect(t2.headline).toBe("The group reaches Fort 20 minutes late");
    expect(t2.detail).toBe("One drive is longer than the plan allows.");
  });

  it("the group does not run ahead of the plan: arriving early is not carried forward", () => {
    const stops: TimingStop[] = [
      { id: "a", name: "A", time: "09:00", stayMin: 30 },
      { id: "b", name: "B", time: "11:00", stayMin: 30 },
      { id: "c", name: "C", time: "12:00" },
    ];
    const t2 = checkDay(stops, drives(15, 40));
    expect(t2.stops.map((s) => [s.arriveMin, s.lateMin])).toEqual([
      [540, 0],
      [585, 0],
      [730, 10],
    ]);
  });

  it("says walks and mixed legs in their own words, and 'About' for a guess", () => {
    const stops: TimingStop[] = [
      { id: "a", name: "Phakding", time: "08:00", stayMin: 0 },
      { id: "b", name: "Monjo", time: "10:00", stayMin: 60 },
      { id: "c", name: "Namche Bazaar", time: "13:00" },
    ];
    const trek = checkDay(stops, [{ minutes: 150, kind: "hike" }, { minutes: 240, kind: "hike", estimate: true }]);
    expect(trek.legs.map((l) => l.text)).toEqual(["2 h 30 min on foot. You allowed 2 h.", "About 4 h on foot. You allowed 2 h."]);
    expect(trek.detail).toBe("Two walks are longer than the plan allows.");
    expect(trek.headline).toBe("This day runs 2 hours 30 minutes over");
    const mixed = checkDay(stops, [{ minutes: 150, kind: "drive" }, { minutes: 240, kind: "boat" }]);
    expect(mixed.legs[1].text).toBe("4 h by boat. You allowed 2 h.");
    expect(mixed.detail).toBe("Two legs are longer than the plan allows.");
  });

  it("a stay that fills the gap leaves no time for the leg, and says so", () => {
    const stops: TimingStop[] = [
      { id: "a", name: "A", time: "09:00", stayMin: 90 },
      { id: "b", name: "B", time: "10:00" },
    ];
    expect(checkDay(stops, drives(20)).legs[0].text).toBe("20 min by road. You allowed no time.");
  });

  it("an unknown stay counts as none, and an unknown leg is not guessed", () => {
    const stops: TimingStop[] = [
      { id: "a", name: "A", time: "09:00" },
      { id: "b", name: "B", time: "10:00" },
      { id: "c", name: "C", time: "11:00" },
    ];
    const t2 = checkDay(stops, drives(45, null));
    expect(t2.stops[0].stayKnown).toBe(false);
    expect(t2.legs[0]).toMatchObject({ allowedMin: 60, tooLong: false });
    expect(t2.legs[1]).toMatchObject({ travelMin: null, text: null, tooLong: false });
    expect(t2.headline).toBeNull();
  });

  it("copes with a day of one stop or none", () => {
    expect(checkDay([], [])).toMatchObject({ stops: [], legs: [], overMin: 0, headline: null, suggestion: null });
    expect(checkDay([JAIPUR[0]], []).stops).toHaveLength(1);
  });
});

describe("a better order", () => {
  it("is not looked for without the route server's matrix", () => {
    expect(checkDay(JAIPUR, JAIPUR_LEGS).suggestion).toBeNull();
  });

  it("the mock-up's day: Jal Mahal second saves 40 minutes, the booked lunch stays, and the day runs 10 minutes over", () => {
    const s = checkDay(JAIPUR, JAIPUR_LEGS, { matrixSeconds: JAIPUR_MATRIX }).suggestion!;
    expect(s.order).toEqual(["amber", "jal", "palace", "lunch"]);
    expect(s.savedMin).toBe(40);
    expect(s.overMin).toBe(10);
    expect(s.times).toEqual({ jal: "11:15", palace: "11:55" });
    expect(s.title).toBe("A quicker order for this day");
    expect(s.text).toBe("Going to Jal Mahal photo stop second saves 40 minutes of driving. The day then runs 10 minutes over.");
    expect(s.estimate).toBe(false);
  });

  it("says when the day then fits", () => {
    const roomy = JAIPUR.map((s) => (s.id === "lunch" ? { ...s, time: "13:45" } : s));
    const s = checkDay(roomy, JAIPUR_LEGS, { matrixSeconds: JAIPUR_MATRIX }).suggestion!;
    expect(s.text).toBe("Going to Jal Mahal photo stop second saves 40 minutes of driving. The day then fits the plan.");
    expect(s.overMin).toBe(0);
  });

  it("says 'about' when the times are guesses", () => {
    const s = checkDay(JAIPUR, JAIPUR_LEGS, { matrixSeconds: JAIPUR_MATRIX, matrixEstimate: true }).suggestion!;
    expect(s.estimate).toBe(true);
    expect(s.text).toContain("saves about 40 minutes of driving");
  });

  it("is not made for less than 10 minutes saved", () => {
    const small = matrix([
      [0, 35, 30, 40],
      [35, 0, 30, 22],
      [30, 28, 0, 25],
      [40, 22, 25, 0],
    ]);
    // amber-jal-palace-lunch = 30 + 28 + 22 = 80, against 90 today
    expect(checkDay(JAIPUR, JAIPUR_LEGS, { matrixSeconds: small }).suggestion?.savedMin).toBe(10);
    small[2][1] = 29 * 60;
    expect(checkDay(JAIPUR, JAIPUR_LEGS, { matrixSeconds: small }).suggestion).toBeNull();
  });

  it("keeps a fixed-time stop in its place, even when moving it would save more", () => {
    const stops: TimingStop[] = [
      { id: "h", name: "Hotel", time: "08:00", stayMin: 0 },
      { id: "a", name: "Fort", time: "08:30", stayMin: 60 },
      { id: "t", name: "Toy train", time: "10:00", stayMin: 60, fixed: true },
      { id: "b", name: "Lake", time: "11:30", stayMin: 30 },
      { id: "c", name: "Market", time: "12:30", stayMin: 30 },
      { id: "n", name: "Night stay", time: "14:00" },
    ];
    // Market is beside the hotel and Lake is beside the night stay; the train sits between
    const m = matrix([
      [0, 30, 20, 40, 5, 45],
      [30, 0, 30, 20, 30, 40],
      [20, 30, 0, 30, 20, 30],
      [40, 20, 30, 0, 30, 5],
      [5, 30, 20, 30, 0, 40],
      [45, 40, 30, 5, 30, 0],
    ]);
    const legs = drives(30, 30, 30, 30, 40);
    const s = checkDay(stops, legs, { matrixSeconds: m }).suggestion!;
    expect(s.order).toEqual(["h", "c", "t", "a", "b", "n"]);
    expect(s.order.indexOf("t")).toBe(2);
    expect(s.times.t).toBeUndefined();
    // 5 + 20 + 30 + 20 + 5 = 80, against 160 today
    expect(s.savedMin).toBe(80);
    expect(s.text).toBe("Visiting Hotel, Market, Toy train, Fort, Lake, Night stay in this order saves 1 hour 20 minutes of driving.");
  });

  it("never makes a fixed stop later than it is today, and never arrives after closing", () => {
    // Going to Jal Mahal first is shorter, but the palace then closes before the group arrives
    const shut = JAIPUR.map((s) => (s.id === "palace" ? { ...s, closesAt: "11:45" } : s));
    expect(checkDay(shut, JAIPUR_LEGS, { matrixSeconds: JAIPUR_MATRIX }).suggestion).toBeNull();
    // On time today; the shorter order would make lunch late because of a long stay moved before it
    const stops: TimingStop[] = [
      { id: "a", name: "A", time: "09:00", stayMin: 0 },
      { id: "b", name: "B", time: "09:30", stayMin: 30 },
      { id: "c", name: "C", time: "13:00", stayMin: 200 },
      { id: "l", name: "Lunch", time: "12:00", fixed: true },
    ].sort((x, y) => x.time.localeCompare(y.time));
    const order = stops.map((s) => s.id);
    expect(order).toEqual(["a", "b", "l", "c"]);
    const m = matrix([
      [0, 30, 30, 5],
      [30, 0, 30, 30],
      [30, 30, 0, 30],
      [5, 5, 30, 0],
    ]);
    expect(checkDay(stops, drives(30, 30, 30), { matrixSeconds: m }).suggestion).toBeNull();
  });

  it("uses the organiser's own leg times for today's order, and gives up when a leg cannot be timed", () => {
    const own = checkDay(JAIPUR, drives(20, 30, 25), { matrixSeconds: JAIPUR_MATRIX }).suggestion!;
    // today is 75 by the organiser's numbers, not the matrix's 90
    expect(own.savedMin).toBe(25);
    const holes = JAIPUR_MATRIX.map((r) => r.slice()) as (number | null)[][];
    holes[0][1] = null;
    expect(checkDay(JAIPUR, drives(null, 30, 25), { matrixSeconds: holes }).suggestion).toBeNull();
  });

  it("is not tried for more than nine movable stops", () => {
    const many: TimingStop[] = Array.from({ length: MAX_MOVABLE + 3 }, (_, i) => ({ id: `s${i}`, name: `Stop ${i}`, time: `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`, stayMin: 10 }));
    const m = many.map((_, i) => many.map((__, j) => Math.abs(i - j) * 600));
    expect(checkDay(many, drives(...many.slice(1).map(() => 10)), { matrixSeconds: m }).suggestion).toBeNull();
  });

  it("tries every order of nine movable stops quickly", () => {
    const n = MAX_MOVABLE + 2;
    const stops: TimingStop[] = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Stop ${i}`, time: `${String(7 + i).padStart(2, "0")}:00`, stayMin: 10 }));
    // places on a line, visited today in a zigzag: 0, 6, 2, 8, 4, 9, 1, 7, 3, 5, 10
    const at = [0, 6, 2, 8, 4, 9, 1, 7, 3, 5, 10];
    const m = at.map((a) => at.map((b) => Math.abs(a - b) * 300));
    const legs = drives(...at.slice(1).map((b, i) => Math.abs(b - at[i]) * 5));
    const t0 = Date.now();
    const s = checkDay(stops, legs, { matrixSeconds: m }).suggestion!;
    expect(Date.now() - t0).toBeLessThan(4000);
    expect(s.order.map((id) => at[Number(id.slice(1))])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(s.savedMin).toBe(legs.reduce((sum, l) => sum + l.minutes!, 0) - 50);
  });
});

describe("from a trip's stops", () => {
  const stop = (id: string, time: string, place: string, lat: number, lng: number, extra: Partial<Stop> = {}): Stop => ({ id, time, place, note: "", coords: { lat, lng }, ...extra });
  const amber = stop("amber", "09:00", "Amber Fort", 26.9855, 75.8513, { stayMin: 120 });
  const palace = stop("palace", "11:10", "City Palace", 26.9258, 75.8237, { stayMin: 90 });
  const jal = stop("jal", "12:45", "Jal Mahal photo stop", 26.9535, 75.8462, { stayMin: 20 });
  const lunch = stop("lunch", "13:30", "Lunch near Hawa Mahal", 26.9239, 75.8267, { fixedTime: true });
  const road = (a: Stop, b: Stop, minutes: number): Stop => ({ ...a, road: { key: roadKey(a, b), km: 10, minutes, line: encodePolyline([a.coords!, b.coords!]) } });
  const day = [road(jal, lunch, 25), lunch, road(palace, jal, 30), road(amber, palace, 35)];

  it("reads stays, fixed times and the app's own leg times, in time order", () => {
    const input = dayInput(day);
    expect(input.stops.map((s) => [s.id, s.stayMin, s.fixed])).toEqual([
      ["amber", 120, false],
      ["palace", 90, false],
      ["jal", 20, false],
      ["lunch", null, true],
    ]);
    expect(input.legs).toEqual([
      { minutes: 35, kind: "drive", estimate: false },
      { minutes: 30, kind: "drive", estimate: false },
      { minutes: 25, kind: "drive", estimate: false },
    ]);
    expect(input.kind).toBe("drive");
    expect(checkDay(input.stops, input.legs).headline).toBe("This day runs 50 minutes over");
  });

  it("uses the organiser's own time for a leg, marks guesses, and holds a train where it is", () => {
    const a = stop("a", "06:00", "Phakding", 27.7402, 86.7128, { legTime: { minutes: 360, toStopId: "b" } });
    const b = stop("b", "12:00", "Trek to Namche Bazaar", 27.8069, 86.714);
    const c = stop("c", "15:00", "Train to Agra", 27.18, 78.01);
    const input = dayInput([a, b, c], (s) => s.place.replace(/^Trek to /, ""));
    expect(input.legs[0]).toEqual({ minutes: 360, kind: "hike", estimate: false, own: true });
    expect(input.legs[1]).toMatchObject({ kind: "train", estimate: true });
    expect(input.stops.map((s) => [s.name, s.fixed])).toEqual([
      ["Phakding", false],
      ["Namche Bazaar", true],
      ["Train to Agra", true],
    ]);
    expect(input.kind).toBeNull();
  });

  const fake = (answers: HttpResult[]) => {
    const asked: string[] = [];
    const http: PoliteHttp = {
      send: async (req) => {
        asked.push(req.url);
        return answers.shift() ?? { ok: false, reason: "offline" };
      },
    };
    return { http, asked };
  };
  const VALHALLA = routerFrom("valhalla+https://routes.example.com");
  const cells = JAIPUR_MATRIX.map((r) => r.map((s) => ({ time: s, distance: s / 100 })));

  it("asks the server's matrix once and suggests the better order", async () => {
    const f = fake([{ ok: true, status: 200, json: { sources_to_targets: cells } }]);
    const t = await dayTiming(day, { router: VALHALLA, http: f.http });
    expect(f.asked).toEqual(["https://routes.example.com/sources_to_targets"]);
    expect(t.headline).toBe("This day runs 50 minutes over");
    expect(t.suggestion?.text).toBe("Going to Jal Mahal photo stop second saves 40 minutes of driving. The day then runs 10 minutes over.");
  });

  it("still checks the day when the server does not answer: there is just no suggested order", async () => {
    const f = fake([{ ok: false, reason: "timeout" }]);
    const t = await dayTiming(day, { router: VALHALLA, http: f.http });
    expect(t.headline).toBe("This day runs 50 minutes over");
    expect(t.suggestion).toBeNull();
  });

  it("does not ask the server when no other order is possible", async () => {
    const f = fake([]);
    await dayTiming([road(amber, lunch, 35), lunch], { router: VALHALLA, http: f.http });
    await dayTiming([{ ...day[3], coords: null }, day[2], day[0], lunch], { router: VALHALLA, http: f.http });
    expect(f.asked).toEqual([]);
  });
});

describe("the plan's own drive times", () => {
  const stops = [{ id: "a", name: "Hotel", time: "08:00" }, { id: "b", name: "Temple", time: "09:30" }];
  it("5 minutes more than the clock times leave is the plan's rounding, 10 is not", () => {
    expect(checkDay(stops, [{ minutes: 95, own: true }])).toMatchObject({ headline: null, detail: null, tooLongLegs: 0 });
    expect(checkDay(stops, [{ minutes: 95 }]).headline).toBe("This day runs 5 minutes over");
    expect(checkDay(stops, [{ minutes: 100, own: true }]).headline).toBe("This day runs 10 minutes over");
  });
});

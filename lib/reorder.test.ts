import { describe, expect, it } from "vitest";
import { intoSlots, missedCutoffs, moveItem, timeSlots, withTimes } from "./reorder";
import { clock, distinctSlots, fitDay } from "./stopTime";
import type { Day, Stop } from "./types";

const stop = (id: string, time: string, extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });
const day = [stop("lunch", "11:00"), stop("temple", "13:30", { closesAt: "18:00" }), stop("falls", "16:30", { closesAt: "17:30" }), stop("hotel", "19:00")];

describe("reorder: stops swap time slots", () => {
  it("moves an item", () => {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 9)).toEqual(["b", "c", "a"]);
  });
  it("keeps the day's times and moves the stops between them", () => {
    const slots = timeSlots(day);
    const order = moveItem(day, 2, 1); // falls before the temple
    const out = intoSlots(order, slots);
    expect(out.map((s) => `${s.id}@${s.time}`)).toEqual(["lunch@11:00", "falls@13:30", "temple@16:30", "hotel@19:00"]);
  });
  it("warns when a stop would start after it closes", () => {
    const out = intoSlots(moveItem(day, 2, 3), timeSlots(day)); // falls last, at 19:00
    expect(missedCutoffs(out).map((s) => s.id)).toEqual(["falls"]);
  });
  it("drops a typed drive time once the stop's time changes", () => {
    const withLeg = [stop("a", "09:00", { legOverride: { km: 10, minutes: 20 } }), stop("b", "10:00")];
    const out = intoSlots(moveItem(withLeg, 0, 1), timeSlots(withLeg));
    expect(out[1].legOverride).toBeNull();
  });
  it("writes times onto the trip as it is now", () => {
    const days: Day[] = [{ title: "", stops: [...day, stop("new", "20:00")] }];
    const next = withTimes(days, 1, { falls: "13:30", temple: "16:30" });
    expect(next[0].stops.find((s) => s.id === "falls")!.time).toBe("13:30");
    expect(next[0].stops.find((s) => s.id === "new")!.time).toBe("20:00");
  });
});

describe("typed km and time between stops, when times change", () => {
  const day = (stops: Stop[]): Day[] => [{ title: "", stops }];
  const named = { km: 197, minutes: 300, toStopId: "b" };

  it("running late keeps them: every stop moves by the same minutes and the order stays", () => {
    const before = day([stop("a", "09:00", { legOverride: named }), stop("b", "14:00", { legOverride: { km: 12, minutes: 30 } }), stop("c", "16:00")]);
    const late = withTimes(before, 1, { a: "10:30", b: "15:30", c: "17:30" });
    expect(late[0].stops.map((s) => [s.time, s.legOverride ?? null])).toEqual([
      ["10:30", named],
      ["15:30", { km: 12, minutes: 30 }],
      ["17:30", null],
    ]);
    // Undo writes the old times back, and the typed legs are still there
    const undone = withTimes(late, 1, { a: "09:00", b: "14:00", c: "16:00" });
    expect(undone[0].stops[0].legOverride).toEqual(named);
    expect(undone[0].stops[1].legOverride).toEqual({ km: 12, minutes: 30 });
  });

  it("a new order keeps a leg that names its next stop (it comes back with the old order), and drops one that can't tell", () => {
    const before = day([stop("a", "09:00", { legOverride: named }), stop("b", "14:00", { legOverride: { km: 12, minutes: 30 } }), stop("c", "16:00")]);
    const swapped = withTimes(before, 1, { a: "14:00", b: "09:00" });
    expect(swapped[0].stops.find((s) => s.id === "a")?.legOverride).toEqual(named);
    expect(swapped[0].stops.find((s) => s.id === "b")?.legOverride).toBeNull();
    expect(withTimes(swapped, 1, { a: "09:00", b: "14:00" })[0].stops.find((s) => s.id === "a")?.legOverride).toEqual(named);
  });
});

describe("reordering stops that share a time", () => {
  it("gives them slots of their own, so the new order is a real change", () => {
    const tied = [stop("a", "22:00"), stop("b", "22:00"), stop("c", "22:00")];
    const slots = distinctSlots(timeSlots(tied));
    expect(slots).toEqual(["22:00", "22:05", "22:10"]);
    const moved = intoSlots(moveItem(tied, 2, 0), slots);
    expect(moved.map((s) => [s.id, s.time])).toEqual([["c", "22:00"], ["a", "22:05"], ["b", "22:10"]]);
  });

  it("leaves slots that already differ alone, and fits ties at the end of the day before midnight", () => {
    expect(distinctSlots(["09:00", "11:30", "16:00"])).toEqual(["09:00", "11:30", "16:00"]);
    expect(distinctSlots(["23:55", "23:55", "23:55"])).toEqual(["23:45", "23:50", "23:55"]);
  });
});

describe("times pushed past the end of the day", () => {
  it("keep their order and stay apart: 22:30, 23:00 and 23:30 pushed by 90 minutes", () => {
    const pushed = [22 * 60 + 30, 23 * 60, 23 * 60 + 30].map((m) => m + 90);
    expect(fitDay(pushed).map(clock)).toEqual(["23:45", "23:50", "23:55"]);
  });

  it("times that fit are written exactly, also after 23:45", () => {
    expect(fitDay([600, 23 * 60 + 50]).map(clock)).toEqual(["10:00", "23:50"]);
    expect(fitDay([540, 600])).toEqual([540, 600]);
  });

  it("a stop that fits is only moved when the ones pushed back need its place", () => {
    expect(fitDay([23 * 60 + 52, 24 * 60 + 10]).map(clock)).toEqual(["23:50", "23:55"]);
    expect(fitDay([20 * 60, 24 * 60 + 10]).map(clock)).toEqual(["20:00", "23:55"]);
  });
});

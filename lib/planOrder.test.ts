import { describe, expect, it } from "vitest";
import { movedOrder, newTimes, stepTime } from "./planOrder";
import type { Stop } from "./types";

const s = (id: string, time: string, done = false): Stop => ({ id, time, place: id, note: "", done });
const day = [s("boat", "05:30", true), s("temple", "09:00"), s("lunch", "13:00"), s("stupa", "15:30"), s("lassi", "19:30")];
const say = (l: Stop[]) => l.map((x) => `${x.time} ${x.id}`);

describe("movedOrder", () => {
  it("swaps the stops, keeps the day's times, and leaves a finished stop alone", () => {
    expect(say(movedOrder(day, "lassi", 1))).toEqual(["05:30 boat", "09:00 temple", "13:00 lassi", "15:30 lunch", "19:30 stupa"]);
    expect(say(movedOrder(day, "lunch", 0))).toEqual(["05:30 boat", "09:00 lunch", "13:00 temple", "15:30 stupa", "19:30 lassi"]);
  });
  it("does nothing past the ends or for a finished stop", () => {
    expect(movedOrder(day, "temple", -1)).toBe(day);
    expect(movedOrder(day, "boat", 2)).toBe(day);
  });
  it("gives stops that share a time an order to change", () => {
    const two = [s("a", "10:00"), s("b", "10:00")];
    const after = movedOrder(two, "b", 0);
    expect(after.map((x) => x.id)).toEqual(["b", "a"]);
    expect(after[0].time < after[1].time).toBe(true);
    expect(newTimes(two, after)).toEqual({ a: "10:05" });
  });
});

describe("stepTime", () => {
  it("is the time of the stop beside it that is still to come", () => {
    expect(stepTime(day, "stupa", -1)).toBe("13:00");
    expect(stepTime(day, "stupa", 1)).toBe("19:30");
    expect(stepTime(day, "temple", -1)).toBeNull();
    expect(stepTime(day, "boat", 1)).toBeNull();
  });
});

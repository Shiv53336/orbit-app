import { describe, expect, it } from "vitest";
import { closingTrouble, fixedStops, movedOrder, newTimes, staying, step } from "./planOrder";
import { withTimes } from "./reorder";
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

describe("a stop with a fixed time", () => {
  const train: Stop = { ...s("train", "11:15"), fixedTime: true };
  const plan = [s("ghat", "09:00"), train, s("lunch", "13:00"), s("fort", "15:30")];

  it("keeps its time and its place while the others change around it", () => {
    expect(say(movedOrder(plan, "fort", 0))).toEqual(["09:00 fort", "11:15 train", "13:00 ghat", "15:30 lunch"]);
    expect(say(movedOrder(plan, "ghat", 1))).toEqual(["09:00 lunch", "11:15 train", "13:00 ghat", "15:30 fort"]);
  });
  it("can't be moved itself", () => {
    expect(movedOrder(plan, "train", 0)).toBe(plan);
    expect(step(plan, "train", -1)).toBeNull();
    expect(step(plan, "train", 1)).toBeNull();
  });
  it("is passed over by a stop that moves one place", () => {
    expect(step(plan, "lunch", -1)).toEqual({ time: "09:00", times: { lunch: "09:00", ghat: "13:00" } });
  });
  it("is also a train or a flight nobody marked, unless the organiser says it can move", () => {
    const ride: Stop = { ...s("home", "11:15"), place: "Train to Delhi", chips: [{ text: "Train", tone: "indigo" }] };
    const day2 = [s("ghat", "09:00"), ride, s("delhi", "20:00")];
    expect(fixedStops(day2).has("home")).toBe(true);
    expect(fixedStops([s("ghat", "09:00"), { ...ride, fixedTime: false }, s("delhi", "20:00")]).has("home")).toBe(false);
  });
  it("stays, as a finished stop does", () => {
    expect([...staying([...plan, s("boat", "05:30", true)])].sort()).toEqual(["boat", "train"]);
  });
});

describe("closingTrouble", () => {
  const shut = (id: string, time: string, closesAt: string): Stop => ({ ...s(id, time), closesAt });
  it("tells a stop reached after it closes from one with too little time left", () => {
    const before = [shut("a", "10:00", "17:00"), s("b", "16:30"), s("c", "18:00")];
    const at = (time: string) => closingTrouble(before, [{ ...before[0], time }]).map((t) => [t.stop.id, t.missed]);
    expect([at("16:00"), at("16:30"), at("18:00")]).toEqual([[], [["a", false]], [["a", true]]]);
  });
  it("leaves alone a short visit the order didn't change", () => {
    const boat = shut("boat", "16:30", "17:00");
    expect(closingTrouble([boat], [boat])).toEqual([]);
  });
});

describe("step", () => {
  it("changes times with the stop beside it that is still to come", () => {
    expect(step(day, "stupa", -1)).toEqual({ time: "13:00", times: { stupa: "13:00", lunch: "15:30" } });
    expect(step(day, "stupa", 1)?.time).toBe("19:30");
    expect(step(day, "temple", -1)).toBeNull();
    expect(step(day, "boat", 1)).toBeNull();
  });
  it("puts a stop just before or after another one at the same time, and leaves that one alone", () => {
    const two = [s("a", "10:00"), s("b", "10:00")];
    expect(step(two, "b", -1)).toEqual({ time: "09:55", times: { b: "09:55" } });
    expect(step(two, "a", 1)).toEqual({ time: "10:05", times: { a: "10:05" } });
    const saved = withTimes([{ title: "", stops: two }], 1, step(two, "b", -1)!.times)[0].stops;
    expect([...saved].sort((x, y) => x.time.localeCompare(y.time)).map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("never jumps over a third stop, or past midnight", () => {
    expect(step([s("x", "09:57"), s("a", "10:00"), s("b", "10:00")], "b", -1)?.time).toBe("09:58");
    expect(step([s("x", "09:59"), s("a", "10:00"), s("b", "10:00")], "b", -1)).toBeNull();
    expect(step([s("a", "23:58"), s("b", "23:58")], "a", 1)?.time).toBe("23:59");
    expect(step([s("a", "00:00"), s("b", "00:00")], "b", -1)).toBeNull();
  });
  it("still works next to a pair that shares a time", () => {
    expect(step([s("a", "10:00"), s("b", "10:00"), s("c", "10:05")], "c", -1)).toEqual({ time: "10:00", times: { c: "10:00", b: "10:05" } });
  });
});

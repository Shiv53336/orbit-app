import { describe, expect, it } from "vitest";
import { withStop } from "./ops";
import { hoursAndMinutes, legFromForm, minutesFrom } from "./stopTiming";
import type { Day, Stop } from "./types";

const stop = (id: string, more: Partial<Stop> = {}): Stop => ({ id, time: "09:00", place: id, note: "", ...more });

describe("a stop saved from the form", () => {
  const timed = stop("a", { stayMin: 90, fixedTime: true, legTime: { minutes: 40, toStopId: "b" }, road: { key: "k", km: 4, minutes: 12, line: "abc" } });
  const days: Day[] = [{ title: "", stops: [timed, stop("b", { time: "11:00" })] }];

  it("keeps the stay, the fixed time, the leg's own time and its route when the form does not mention them", () => {
    const [saved] = withStop(days, 1, stop("a", { note: "Shoes off inside" }))[0].stops;
    expect(saved).toMatchObject({ note: "Shoes off inside", stayMin: 90, fixedTime: true, legTime: { minutes: 40, toStopId: "b" }, road: { key: "k" } });
  });

  it("clears them when the form says so", () => {
    const [saved] = withStop(days, 1, stop("a", { stayMin: null, fixedTime: false, legTime: null }))[0].stops;
    expect(saved).toMatchObject({ stayMin: null, fixedTime: false, legTime: null });
  });
});

describe("the times typed in the stop form", () => {
  it("reads hours and minutes, and puts them back", () => {
    expect([minutesFrom("1", "30"), minutesFrom("", "45"), minutesFrom("2", ""), minutesFrom("", ""), minutesFrom("0", "0")]).toEqual([90, 45, 120, null, null]);
    expect([hoursAndMinutes(90), hoursAndMinutes(45), hoursAndMinutes(120), hoursAndMinutes(null)]).toEqual([{ h: "1", m: "30" }, { h: "", m: "45" }, { h: "2", m: "" }, { h: "", m: "" }]);
  });

  it("a time alone keeps the map's distance; with km it replaces both", () => {
    expect(legFromForm(null, 40, "b")).toEqual({ legOverride: null, legTime: { minutes: 40, toStopId: "b" } });
    expect(legFromForm(12.4, 40, "b")).toEqual({ legOverride: { km: 12.4, minutes: 40, toStopId: "b" }, legTime: null });
  });

  it("nothing is kept without a time or a next stop", () => {
    expect(legFromForm(12, null, "b")).toEqual({ legOverride: null, legTime: null });
    expect(legFromForm(12, 40, undefined)).toEqual({ legOverride: null, legTime: null });
  });
});

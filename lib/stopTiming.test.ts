import { describe, expect, it } from "vitest";
import { withStop } from "./ops";
import { dayRoute, fmtKm, legBetween } from "./geo";
import { distanceText, hoursAndMinutes, legFromForm, minutesFrom, readDistance } from "./stopTiming";
import type { Day, Stop } from "./types";
import { toKm } from "./units";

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

  it("km without a time are kept, and Orbit works the time out from them (STP-21)", () => {
    expect(legFromForm(210, null, "b")).toEqual({ legOverride: { km: 210, minutes: 0, toStopId: "b" }, legTime: null });
    const a = { id: "a", time: "09:00", place: "A", note: "", ...legFromForm(210, null, "b") };
    expect(legBetween(a, { id: "b", time: "15:00", place: "B", note: "" })).toMatchObject({ km: 210, minutes: 280, estimated: false });
  });

  it("reads a distance with a decimal mark, in any script (STP-1, STP-3)", () => {
    expect(["6.3", "6,3", "210", "٦٫٣", "६.३", "", "abc"].map((t) => readDistance(t))).toEqual([6.3, 6.3, 210, 6.3, 6.3, null, null]);
    // "1,234" is a thousand and more where the comma marks thousands, and 1.2 where it is the decimal mark
    expect([readDistance("1,234", "."), readDistance("1,234", ","), readDistance("1.234", ","), readDistance("1,234.5", ".")]).toEqual([1234, 1.2, 1234, 1234.5]);
    expect([distanceText(6.3), distanceText(6.3, ","), distanceText(210)]).toEqual(["6.3", "6,3", "210"]);
  });

  it("nothing is kept without a next stop", () => {
    expect(legFromForm(null, null, "b")).toEqual({ legOverride: null, legTime: null });
    expect(legFromForm(12, 40, undefined)).toEqual({ legOverride: null, legTime: null });
  });
});

it("a day with one way of 2 miles says 2 miles, as the way itself does (STP-23)", () => {
  const stops = [
    { id: "a", time: "09:00", place: "Lincoln Memorial", note: "", done: false, coords: { lat: 38.8893, lng: -77.0502 }, legOverride: { km: toKm(2, "mi"), minutes: 10, toStopId: "b" } },
    { id: "b", time: "14:00", place: "Union Station", note: "", done: false, coords: { lat: 38.8973, lng: -77.0063 } },
  ];
  expect(fmtKm(dayRoute(stops).km, false, "mi")).toBe("2\u00a0mi");
});

import { describe, expect, it } from "vitest";
import { albumDays, albumFrom, clock, layPrints, printRatio, printTilt, soFar } from "./album";
import type { Day, Stop } from "./types";

const p = (id: string, width: number, height: number) => ({ id, width, height });
const ids = (list: { photo: { id: string }; wide: boolean }[]) => list.map((x) => x.photo.id + (x.wide ? "!" : "")).join(" ");

describe("album prints", () => {
  it("tilts a photo the same way every time, and not all photos alike", () => {
    expect(printTilt("p7", false)).toEqual(printTilt("p7", false));
    const many = Array.from({ length: 60 }, (_, i) => printTilt(`photo-${i}`, false).tilt);
    expect(new Set(many).size).toBeGreaterThan(4);
    expect(Math.max(...many.map(Math.abs))).toBeLessThanOrEqual(2.1);
  });

  it("leans a wide print less", () => {
    for (const id of ["a", "b", "c", "kx1"]) expect(Math.abs(printTilt(id, true).tilt)).toBeLessThan(Math.abs(printTilt(id, false).tilt));
  });

  it("keeps each photo's own shape", () => {
    expect(printRatio({ width: 4032, height: 3024 })).toBeCloseTo(4 / 3, 2);
    expect(printRatio({ width: 3024, height: 4032 })).toBe(0.75);
    expect(printRatio({ width: 900, height: 900 })).toBe(1);
    expect(printRatio({ width: 12000, height: 2000 })).toBe(3);
    expect(printRatio({ width: 0, height: 0 })).toBe(1);
  });

  it("gives wide photos a row and pairs the rest", () => {
    expect(ids(layPrints([p("a", 4, 3), p("b", 3, 4), p("c", 1, 1)]))).toBe("a! b c");
  });

  it("lets a wide photo go first when a pair is still coming, so no row has a gap", () => {
    expect(ids(layPrints([p("a", 1, 1), p("b", 4, 3), p("c", 3, 4)]))).toBe("b! a c");
  });

  it("gives a photo left over a row of its own", () => {
    expect(ids(layPrints([p("a", 1, 1), p("b", 1, 1), p("c", 3, 4)]))).toBe("a b c!");
    expect(ids(layPrints([p("a", 3, 4), p("b", 4, 3)]))).toBe("a! b!");
    expect(layPrints([])).toEqual([]);
  });

  it("loses no photo", () => {
    const list = Array.from({ length: 41 }, (_, i) => p(`p${i}`, [4, 3, 1][i % 3], 3));
    expect(new Set(layPrints(list).map((x) => x.photo.id)).size).toBe(41);
  });
});

describe("album words", () => {
  const at = (day: number | null, t: number) => ({ day, takenAt: t, uploadedAt: 0 });
  it("shows the newest day first and each day from morning to night", () => {
    const days = albumDays([at(1, 5), at(2, 9), at(2, 3), at(null, 1), at(1, 2)]);
    expect(days.map((d) => d.day)).toEqual([2, 1]);
    expect(days[0].items.map((x) => x.takenAt)).toEqual([3, 9]);
  });

  it("says who the photos are from", () => {
    const members = [
      { id: "m1", name: "Shiv Rao" },
      { id: "m2", name: "Mrs. Asha Rao" },
    ];
    const by = (...who: string[]) => who.map((uploaderMemberId) => ({ uploaderMemberId }));
    expect(albumFrom(by("m1", "m2", "m1"), "m1", members)).toBe("From 2 of you");
    expect(albumFrom(by("m1"), "m1", members)).toBe("From you");
    expect(albumFrom(by("m2"), "m1", members)).toBe("From Asha");
    expect(albumFrom(by("gone"), "m1", members)).toBe("From one person");
    expect(albumFrom([], "m1", members)).toBe("");
  });

  it("writes a length as minutes and seconds", () => {
    expect([clock(23), clock(55.4), clock(75), clock(0)]).toEqual(["0:23", "0:55", "1:15", "0:00"]);
  });
});

describe("the trip so far", () => {
  const s = (id: string, done: boolean): Stop => ({ id, time: "09:00", place: id, note: "", done });
  const day = (...stops: Stop[]): Day => ({ title: "", stops });
  const trip = { startDate: "2026-12-27", days: [day(s("a", true), s("b", true)), day(s("c", true), s("d", false))] };
  it("keeps only what is ticked off, while the trip is on", () => {
    const part = soFar(trip, new Date(2026, 11, 28, 9))!;
    expect(part.days.map((d) => d.stops.map((x) => x.id))).toEqual([["a", "b"], ["c"]]);
    expect(trip.days[1].stops).toHaveLength(2);
  });
  it("is the whole trip before it, after it, with nothing ticked and with all ticked", () => {
    expect(soFar(trip, new Date(2026, 11, 20))).toBeNull();
    expect(soFar(trip, new Date(2027, 0, 9))).toBeNull();
    expect(soFar({ ...trip, days: [day(s("a", false)), day()] }, new Date(2026, 11, 28))).toBeNull();
    expect(soFar({ ...trip, days: [day(s("a", true)), day()] }, new Date(2026, 11, 28))).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { destinationOf, destinationRange, evenDays, fitDays, isEvenSplit, spanLabel, toDestinations } from "./destinations";
import { addPlaces } from "./arrange";

describe("trips with several places", () => {
  it("turns stays into day ranges", () => {
    const d = toDestinations([
      { id: "a", name: "Srisailam", days: 2 },
      { id: "b", name: "Mahanandi", days: 1 },
      { id: "c", name: "Tirupati", coords: { lat: 13.6, lng: 79.4 }, days: 2 },
    ]);
    expect(d.map((x) => [x.name, x.fromDay, x.toDay])).toEqual([["Srisailam", 1, 2], ["Mahanandi", 3, 3], ["Tirupati", 4, 5]]);
    expect(d[2].coords).toEqual({ lat: 13.6, lng: 79.4 });
    expect("coords" in d[0]).toBe(false);
    expect([spanLabel(3, 3), spanLabel(1, 2)]).toEqual(["Day 3", "Days 1–2"]);
  });

  it("fits the stays to the trip's length", () => {
    expect(fitDays([2, 1], 5)).toEqual([2, 3]);
    expect(fitDays([3, 2, 1], 5)).toEqual([2, 2, 1]);
    expect(fitDays([2, 2, 1], 4)).toEqual([2, 1, 1]);
    // More places than days: each keeps one, and the total stays too high
    expect(fitDays([1, 1, 1], 2)).toEqual([1, 1, 1]);
  });

  it("finds the place of each day", () => {
    const trip = { destinations: toDestinations([{ id: "a", name: "A", days: 2 }, { id: "b", name: "B", days: 1 }]) };
    expect([1, 2, 3, 4].map((n) => destinationOf(trip, n)?.name)).toEqual(["A", "A", "B", "B"]);
    expect(destinationOf({ destinations: trip.destinations.slice(0, 1) }, 1)).toBeNull();
    expect(destinationRange(trip.destinations[1], 5, true)).toEqual({ from: 3, to: 5 });
    expect(destinationRange(trip.destinations[1], 2, true)).toBeNull();
  });

  it("puts picked places only on that place's days", () => {
    const at = (lat: number, lng: number) => ({ lat, lng });
    const empty = Array.from({ length: 5 }, () => ({ title: "", stops: [] }));
    const r = addPlaces(empty, [{ title: "P1", at: at(13.6, 79.4) }, { title: "P2", at: at(13.7, 79.4) }, { title: "P3", at: at(13.8, 79.4) }], "spread", { from: 4, to: 5 });
    expect(r.added).toBe(3);
    expect(r.days.map((d) => d.stops.length)).toEqual([0, 0, 0, 2, 1]);
    const mine = addPlaces(empty, [{ title: "P1", at: at(13.6, 79.4) }], "day1", { from: 3, to: 3 });
    expect(mine.days[2].stops.map((s) => s.place)).toEqual(["P1"]);
  });

  it("gives places added to a day that has stops times after the ones already there", () => {
    const at = (lat: number, lng: number) => ({ lat, lng });
    const stop = (time: string, place: string) => ({ id: place, time, place, note: "" });
    const days = [{ title: "", stops: [stop("09:00", "Breakfast"), stop("12:15", "Temple")] }, { title: "", stops: [] }, { title: "", stops: [stop("21:30", "Dinner")] }];
    const more = [{ title: "P1", at: at(13.6, 79.4) }, { title: "P2", at: at(13.7, 79.4) }];
    // Day 1's last stop is at 12:15, so the new ones take the next free slots
    expect(addPlaces(days, more, "day1").days[0].stops.map((s) => `${s.time} ${s.place}`)).toEqual(["09:00 Breakfast", "12:15 Temple", "13:30 P1", "15:30 P2"]);
    // An empty day still starts at 9:00, and a place already on the day leaves no gap
    expect(addPlaces(days, more, "day1", { from: 2, to: 2 }).days[1].stops.map((s) => s.time)).toEqual(["09:00", "11:00"]);
    expect(addPlaces(days, [{ title: "Temple", at: at(13.6, 79.4) }, ...more], "day1").days[0].stops.map((s) => s.time)).toEqual(["09:00", "12:15", "13:30", "15:30"]);
    // A day that ends late has its free hours before that: they go there, and not all at 10:00 PM (STP-15)
    expect(addPlaces(days, more, "day1", { from: 3, to: 3 }).days[2].stops.map((s) => s.time)).toEqual(["21:30", "09:00", "11:00"]);
    // Today, nothing at an hour that has passed
    expect(addPlaces(days, more, "day1", { from: 3, to: 3 }, { day: 3, nowMin: 14 * 60 }).days[2].stops.map((s) => s.time)).toEqual(["21:30", "15:30", "17:30"]);
    // A day with no gap left: after everything else, each at its own time
    const full = Array.from({ length: 16 }, (_, i) => stop(`${String(7 + i).padStart(2, "0")}:00`, `S${i}`));
    const late = addPlaces([{ title: "", stops: full }], more, "day1").days[0].stops.slice(-2).map((s) => s.time);
    expect(new Set(late).size).toBe(2);
    expect(late.every((t) => t > "22:00")).toBe(true);
  });
});

describe("evenDays", () => {
  it("shares the days, spare ones at the ends first", () => {
    expect(evenDays(3, 5)).toEqual([2, 1, 2]);
    expect(evenDays(2, 5)).toEqual([3, 2]);
    expect(evenDays(3, 6)).toEqual([2, 2, 2]);
    expect(evenDays(4, 11)).toEqual([3, 3, 2, 3]);
    expect(evenDays(1, 7)).toEqual([7]);
    expect(evenDays(0, 4)).toEqual([]);
  });
  it("gives each place a day when there are more places than days", () => {
    expect(evenDays(4, 2)).toEqual([1, 1, 1, 1]);
  });
  it("always adds up when there are enough days", () => {
    for (let total = 1; total <= 20; total++) for (let n = 1; n <= total; n++) expect(evenDays(n, total).reduce((a, b) => a + b, 0)).toBe(total);
  });
  it("tells an even split from one changed by hand", () => {
    expect(isEvenSplit([5], 5)).toBe(true);
    expect(isEvenSplit([2, 1, 2], 5)).toBe(true);
    expect(isEvenSplit([1, 2, 2], 5)).toBe(false);
  });
});

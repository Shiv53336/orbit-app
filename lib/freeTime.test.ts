import { describe, expect, it } from "vitest";
import { bestTime, freeTimes, hoursOf, nearestTime, timeClash } from "./freeTime";
import { sayGap } from "./planWords";
import type { Stop } from "./types";

const at = (lat: number, lng: number) => ({ lat, lng });
const s = (id: string, time: string, x: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...x });
/** The approved example: a day in Varanasi, with a gap after the temple and one after Sarnath */
const day: Stop[] = [
  s("Sunrise boat ride", "05:30", { done: true, coords: at(25.289, 83.0067) }),
  s("Kashi Vishwanath Temple", "09:00", { coords: at(25.3109, 83.0107) }),
  s("Lunch at Kashi Chat Bhandar", "13:00", { coords: at(25.31, 83.004) }),
  s("Sarnath, Dhamek Stupa", "15:30", { coords: at(25.381, 83.0244) }),
  s("Blue Lassi", "19:30", { coords: at(25.3105, 83.011) }),
];
const assi = { coords: at(25.2887, 83.0067) };

describe("freeTimes", () => {
  it("finds the gaps a place fits in, and none before a stop that is done", () => {
    const list = freeTimes(day, assi, { nowMin: 500 });
    expect(list.every((f) => !f.before?.done)).toBe(true);
    expect(list.map((f) => `${f.time} ${f.after?.id}`)).toEqual(["10:15 Kashi Vishwanath Temple", "17:00 Sarnath, Dhamek Stupa", "20:45 Blue Lassi"]);
    expect(list[0]).toMatchObject({ time: "10:15", after: { id: "Kashi Vishwanath Temple" } });
  });
  it("today, offers nothing earlier than a quarter of an hour from now", () => {
    for (const f of freeTimes(day, assi, { nowMin: 18 * 60 })) expect(f.time >= "18:15").toBe(true);
  });
  it("starts an empty day at nine, or later when nine has gone", () => {
    expect(freeTimes([], { coords: null })).toEqual([{ time: "09:00", after: null, before: null, addKm: 0 }]);
    expect(freeTimes([], { coords: null }, { nowMin: 11 * 60 })[0].time).toBe("11:15");
  });
  it("keeps the closing time and how long each stop takes", () => {
    const two = [s("a", "09:00", { stayMin: 180 }), s("b", "18:00")];
    expect(freeTimes(two, { coords: null })[1]).toMatchObject({ time: "12:00", after: { id: "a" } });
    expect(freeTimes(two, { coords: null, closesAt: "12:30" }).map((f) => f.time)).toEqual(["08:00"]);
  });
  it("offers nothing after the train home on the last day", () => {
    const last = [s("Kachori breakfast", "08:30"), s("Train home", "11:15")];
    expect(freeTimes(last, { coords: null }, { lastDay: true }).some((f) => f.after?.id === "Train home")).toBe(false);
    expect(freeTimes(last, { coords: null }).some((f) => f.after?.id === "Train home")).toBe(true);
  });
  it("still offers a time after a late last stop", () => {
    expect(freeTimes([s("Dinner", "20:30")], { coords: null }).at(-1)).toMatchObject({ time: "21:30", after: { id: "Dinner" } });
  });
});

describe("a name or a closing time that says when", () => {
  it("offers the evening to a bar that closes after midnight, and not the morning (STP-4)", () => {
    const dinner = [s("Dinner", "19:00")];
    const list = freeTimes(dinner, { coords: null, closesAt: "01:00", name: "Jazz bar" });
    expect(list.map((f) => [f.time, f.after?.id ?? null])).toEqual([["18:00", null], ["20:00", "Dinner"]]);
    expect(bestTime(list, "Jazz bar")?.time).toBe("20:00");
    expect(timeClash(dinner, "20:00", { coords: null, closesAt: "01:00" })).toBeNull();
    // A place that shuts at 1 PM is still a morning place
    expect(freeTimes([], { coords: null, closesAt: "13:00" })[0].time).toBe("09:00");
  });

  it("offers a dinner in the evening and a lunch at midday (STP-16)", () => {
    const busy = [s("Temple", "08:00"), s("Museum", "16:00"), s("Walk", "17:00")];
    const pick = (name: string) => bestTime(freeTimes(busy, { coords: null, name }), name)?.time;
    expect([pick("Dinner with cousins"), pick("Lunch"), pick("Cena con amigos"), pick("Tea with cousins")]).toEqual(["19:30", "13:00", "19:30", "09:00"]);
    expect(bestTime(freeTimes([], { coords: null, name: "Dinner" }), "Dinner")?.time).toBe("19:30");
    expect(hoursOf("Sunset Point hotel")).toBeNull();
  });

  it("keeps a gap that starts on the road apart from the one after getting there (STP-33)", () => {
    expect([sayGap("Leave for Mahanandi", "Mahanandi check-in"), sayGap("Mahanandi — check-in", null), sayGap(null, "Lunch at Taj"), sayGap(null, null)]).toEqual(["On the way to Mahanandi", "After Mahanandi", "Before lunch", "Free all day"]);
    expect(timeClash([s("Leave for Mahanandi", "13:30")], "13:45", { coords: null })?.text).toContain("Too soon after leaving for Mahanandi");
  });
});

describe("bestTime", () => {
  it("adds the least way, and prefers a gap between two stops", () => {
    expect(bestTime(freeTimes(day, assi, { nowMin: 500 }))?.after?.id).toBe("Kashi Vishwanath Temple");
    // Next door to Sarnath: right before it or right after it, not across town
    expect(["Lunch at Kashi Chat Bhandar", "Sarnath, Dhamek Stupa"]).toContain(bestTime(freeTimes(day, { coords: at(25.3815, 83.024) }, { nowMin: 500 }))?.after?.id);
    expect(bestTime([])).toBeNull();
  });
  it("finds the free time nearest to a picked one", () => {
    expect(nearestTime(freeTimes(day, assi, { nowMin: 500 }), "12:30")?.time).toBe("10:15");
  });
});

describe("timeClash", () => {
  it("says what a time runs into, and which stop", () => {
    expect(timeClash(day, "12:30", assi, { nowMin: 500 })).toMatchObject({ text: expect.stringMatching(/^Too close to lunch at 1:00/), stopId: "Lunch at Kashi Chat Bhandar" });
    expect(timeClash(day, "09:30", assi, { nowMin: 500 })).toMatchObject({ text: expect.stringMatching(/^Too soon after Kashi Vishwanath Temple\. You'd get here around 10:15/) });
    expect(timeClash(day, "10:15", assi, { nowMin: 500 })).toBeNull();
  });
  it("knows a time that has gone, a place that has closed and a train that has left", () => {
    expect(timeClash(day, "08:00", assi, { nowMin: 500 })?.text).toBe("That time has already passed.");
    expect(timeClash([], "16:30", { coords: null, closesAt: "17:00" })?.text).toMatch(/closes at 5:00.*done/);
    expect(timeClash([], "18:00", { coords: null, closesAt: "17:00" })?.text).toMatch(/before you get there/);
    expect(timeClash([s("Train home", "11:15")], "12:00", { coords: null }, { lastDay: true })).toMatchObject({ text: expect.stringMatching(/Your train leaves at 11:15/), stopId: "Train home" });
  });
  it("does not hold a stop that is already done against it", () => {
    expect(timeClash([s("a", "09:00", { done: true })], "09:15", { coords: null })).toBeNull();
  });
});

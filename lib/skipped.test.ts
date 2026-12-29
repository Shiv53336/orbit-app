import { describe, expect, it } from "vitest";
import { bedStop } from "@/components/trip/plan/late";
import { canSkip, lateChoices, ruleSuggestions, shutBy, shiftPlan } from "./cutoff";
import { dayProgress, fmtMinutes, todayIndex } from "./dates";
import { dayTotals } from "./dayNumbers";
import { mapsDayLink } from "./geo";
import { dayView } from "./homeTrip";
import { liveStop } from "./liveStop";
import { saysDay } from "./planWords";
import { stopName, tellsSomething } from "./stopNotes";
import { going, isSkipped, PUT_BACK, SKIP } from "./skipped";
import type { Stop, Trip } from "./types";

const S = (id: string, time: string, o: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...o });
const at = (h: number, m = 0) => h * 60 + m;
const pin = (lat: number) => ({ lat, lng: 78 });

describe("a skipped stop", () => {
  const stops = [S("fort", "09:00", { coords: pin(17) }), S("tea", "11:00", { coords: pin(18), note: "Meet Imran", ...SKIP }), S("lake", "13:00", { coords: pin(17.1) })];
  const trip = { startDate: "2026-12-29", days: [{ title: "", stops }] } as unknown as Trip;
  const now = new Date(2026, 11, 29, 11, 30);

  it("stays in the day and is left out of everything that is worked out from it", () => {
    expect(todayIndex(trip, now)).toBe(1);
    expect(liveStop(trip, now, true)).toMatchObject({ stop: { id: "fort" }, here: true, count: 2 });
    expect(dayView(trip, 1)).toMatchObject({ done: 0, stops: [{ id: "fort" }, { id: "lake" }] });
    expect(dayTotals(trip.days[0]).km).toBe(dayTotals({ stops: [stops[0], stops[2]] }).km);
    expect(dayProgress(trip, now)).toEqual([0]);
    expect(mapsDayLink(stops)!.url).not.toContain("18%2C78");
  });

  it("is a stop like any other once it is put back, or unticked by an app that doesn't know skipped ones", () => {
    expect(isSkipped({ ...stops[1], ...PUT_BACK })).toBe(false);
    expect(isSkipped({ ...stops[1], done: false })).toBe(false);
    expect(going([{ ...stops[1], ...PUT_BACK }])).toHaveLength(1);
    expect({ ...stops[1], ...PUT_BACK }.note).toBe("Meet Imran");
  });
});

describe("Running late", () => {
  const museum = S("museum", "11:00", { closesAt: "12:00" });

  it("says closed at the very minute a place closes", () => {
    const plan = shiftPlan([S("fort", "09:00"), museum], 60, [], null, at(8, 30));
    expect(plan.outcome.checks.map(shutBy)).toEqual([true]);
    expect(plan.outcome.level).toBe("red");
  });

  it("never offers to skip setting off, getting there or a check-in", () => {
    for (const place of ["Leave Hyderabad", "Leave for Mahanandi", "To Madurai", "Drive to Goa", "Reach Tirumala", "Hotel check-in", "Check out", "Train to Agra"]) expect([place, canSkip({ place })]).toEqual([place, false]);
    for (const place of ["Charminar", "Lunch", "Tomb of Humayun", "Goa beach"]) expect([place, canSkip({ place })]).toEqual([place, true]);
    expect(ruleSuggestions([S("Leave Hyderabad", "09:00"), museum], 60, 2, at(8, 30)).map((x) => x.kind)).toEqual(["move"]);
  });

  it("names the stops as the reader sees them", () => {
    const list = ruleSuggestions([S("चारमिनार", "09:00", { placeEn: "Charminar" }), museum], 60, 2, at(8, 30), (s) => s.placeEn ?? s.place);
    expect(list.map((x) => x.title)).toEqual(["Move museum to Day 2", "Skip Charminar"]);
  });

  it("gives a group that is far behind longer times to choose from", () => {
    const day = [S("a", "07:00", { done: true }), S("b", "09:00"), S("c", "12:00")];
    expect(lateChoices(day, 95, at(10, 30))).toEqual([95, 120, 180, 240]);
    expect(lateChoices([S("a", "09:00"), S("b", "12:00")], 0, at(8))).toEqual([15, 30, 60, 90]);
  });

  it("knows where the bed is", () => {
    const day = [S("Check out of the hotel", "12:30"), S("Tirupati check-in", "18:35"), S("Sleep early", "22:35")];
    expect(bedStop(day)?.time).toBe("18:35");
    expect(bedStop([S("Fort", "15:00"), S("Dinner", "20:00")])).toBeNull();
  });

  it("writes a time after midnight plainly", () => expect(fmtMinutes(25 * 60)).toBe("1:00 AM"));
});

describe("Notes", () => {
  it("keeps a stop's name whole where it is no list", () => {
    expect(["(Optional) Museum of Art", "Reach 5,000 steps viewpoint", "Sarnath, Dhamek Stupa", "Goa Airport (GOI)", "(Optional)"].map(stopName)).toEqual(["Museum of Art", "Reach 5,000 steps viewpoint", "Sarnath", "Goa Airport", "(Optional)"]);
  });
  it("lists only notes that say something", () => {
    for (const n of ["39 km", "NH44", "NH 765, 120 km", "about 2 h 30 min", "via NH-44", " ", ""]) expect([n, tellsSomething(n)]).toEqual([n, false]);
    for (const n of ["Carry ID", "39 km of ghat road, shut at night", "2 tickets", "Gate 4", "1–2 hours on weekends"]) expect([n, tellsSomething(n)]).toEqual([n, true]);
  });
  it("finds a day however its date is typed", () => {
    const d = new Date(2027, 0, 23);
    for (const q of ["jan 23", "23 jan", "january 23", "sat 23", "saturday", "23rd january", "day 1"]) expect([q, saysDay(q, 1, d)]).toEqual([q, true]);
    for (const q of ["jan 2", "day 2", "sunset", "museum", "feb 23"]) expect([q, saysDay(q, 1, d)]).toEqual([q, false]);
  });
});

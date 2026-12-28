import { describe, expect, it } from "vitest";
import { applyImport, planImport, type PickedStop } from "./apply";
import { parseItineraryText } from "./parse";
import { alreadyThere, isDayLine, matchLines, type ReviewItem } from "./review";
import type { Stop } from "../types";

const TEXT = `Varanasi plan
Monday 28 Dec
11 am Assi Ghat walk
Boat ride in the evening
Tuesday 29 Dec
11.45 Durga mandir
Godowlia market for bangles`;
const lines = TEXT.split("\n");
const at = (key: string, time: string, place: string, over: object = {}) => ({ key, time, place, ...over });

describe("matchLines", () => {
  it("finds the line each stop was read from", () => {
    const got = matchLines(lines, [at("a", "11:00", "Assi Ghat"), at("b", "17:30", "Evening boat ride", { guessed: true }), at("c", "11:45", "Durga Temple"), at("d", "14:45", "Godowlia Market", { guessed: true })]);
    expect(got).toEqual([null, null, "a", "b", null, "c", "d"]);
  });
  it("gives a line to one stop only, and takes equal lines from the top down", () => {
    const got = matchLines(["Hotel check in", "Lunch", "Hotel check in"], [at("a", "09:00", "Hotel check in"), at("b", "12:00", "Lunch"), at("c", "20:00", "Hotel check in")]);
    expect(got).toEqual(["a", "b", "c"]);
  });
  it("leaves out a stop that is worded in no line, and never matches on the time alone", () => {
    expect(matchLines(["11 am Assi Ghat walk"], [at("a", "11:00", "Kashi Vishwanath Temple")])).toEqual([null]);
    expect(matchLines(["11 am Assi Ghat walk"], [at("a", "11:00", "")])).toEqual([null]);
  });
  it("works for a plan in another script, with the original or the English name", () => {
    expect(matchLines(["सकाळी ९ काशी विश्वनाथ मंदिर"], [at("a", "09:00", "काशी विश्वनाथ मंदिर")])).toEqual(["a"]);
    expect(matchLines(["9 am Kashi Vishwanath"], [at("a", "09:00", "काशी विश्वनाथ", { placeEn: "Kashi Vishwanath Temple" })])).toEqual(["a"]);
  });
  it("matches what the offline reader reads", () => {
    const text = "Day 1 (Dec 18):\n07:15 AM - IndiGo 6E-412 flight Pune to Varanasi\n05:45 PM - Dashashwamedh Ghat Ganga Aarti";
    const d = parseItineraryText(text, "2026-12-18", { end: "2026-12-19" })!;
    const stops = d.days.flatMap((x) => x.stops.map((s, i) => ({ key: `${x.day}-${i}`, time: s.time, place: s.place, guessed: s.estimated })));
    expect(matchLines(text.split("\n"), stops)).toEqual([null, "1-0", "1-1"]);
  });
});

describe("isDayLine", () => {
  it("knows a day's heading from a stop", () => {
    for (const l of ["Day 2", "Tuesday 29 Dec", "Tue 29 Dec", "*29 December*", "Dec 29, Sarnath", "- Day 1 (Dec 18):"]) expect(isDayLine(l)).toBe(true);
    for (const l of ["11 am Assi Ghat walk", "Sunrise boat ride", "Boat ride", "Monkey temple", "Market street"]) expect(isDayLine(l)).toBe(false);
  });
});

describe("alreadyThere", () => {
  const stop = (id: string, time: string, place: string): Stop => ({ id, time, place, note: "" });
  const item = (key: string, day: number, time: string, place: string): ReviewItem => ({ key, day, time, place, coords: null });

  it("marks what is on its day already", () => {
    const days = [{ stops: [stop("s1", "08:30", "Kachori breakfast")] }, { stops: [] }];
    expect([...alreadyThere(days, [item("a", 1, "09:00", "Kachori breakfast"), item("b", 2, "09:00", "Kachori breakfast")])]).toEqual(["a"]);
  });
  it("says the same as the import itself", () => {
    const days = [{ title: "", stops: [stop("s1", "14:00", "Hotel Sun"), stop("s2", "09:00", "Amber Fort")] }];
    const trip = { startDate: "2027-01-01", days };
    const items = [item("a", 1, "09:00", "Visit Amber Fort"), item("b", 1, "14:00", "Hotel Sun"), item("c", 1, "20:00", "Hotel Sun"), item("d", 1, "21:00", "Dinner"), item("e", 1, "21:00", "dinner")];
    const draft = { title: "", days: [{ day: 1, date: null, title: "", stay: "", stops: [] }] };
    const picked: PickedStop[] = items.map((x) => ({ ...x, note: "", mode: "stop", estimated: false }));
    const r = applyImport(trip, draft, planImport(trip, draft), picked);
    const there = alreadyThere(days, items);
    expect([...there]).toEqual(["a", "b", "e"]);
    expect(r.skipped).toBe(there.size);
    expect(r.added).toBe(items.length - there.size);
  });
});

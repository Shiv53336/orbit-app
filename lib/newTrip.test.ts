import { describe, expect, it } from "vitest";
import { TRIP_IDEAS, autoTripName, calendarMonths, countryOf, daysWithSights, daysWords, lastDay, moveDay, ownSights, placeCase, shareDays, sharedEvenly, shortAbout, sightsLine, typedPlace } from "./newTrip";
import { placeScene } from "./silhouette";
import type { PlaceStay } from "./destinations";

const stay = (name: string, days: number): PlaceStay => ({ id: name.toLowerCase(), name, coords: null, days });
const ds = (s: PlaceStay[]) => s.map((x) => x.days);

describe("autoTripName", () => {
  it("names a trip after its places", () => {
    expect(autoTripName([])).toBe("");
    expect(autoTripName([{ name: "Kyoto", detail: "Japan" }])).toBe("Kyoto trip");
    expect(autoTripName([{ name: "Kyoto" }, { name: "Nara" }])).toBe("Kyoto and Nara");
  });
  it("uses the country for three or more places in one, and counts them otherwise", () => {
    expect(autoTripName([{ name: "Kyoto", detail: "Kyoto Prefecture, Japan" }, { name: "Nara", detail: "Japan" }, { name: "Osaka", detail: "Japan" }])).toBe("Japan trip");
    expect(autoTripName([{ name: "Paris", detail: "France" }, { name: "Rome", detail: "Italy" }, { name: "Bern", detail: "Switzerland" }])).toBe("Paris and 2 more");
    expect(autoTripName([{ name: "A" }, { name: "B" }, { name: "C" }])).toBe("A and 2 more");
  });
  it("never goes past the length a trip's name may have", () => {
    const long = "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch";
    expect(autoTripName([{ name: long }, { name: long }]).length).toBeLessThanOrEqual(60);
  });
});

describe("placeCase", () => {
  it("gives a place typed in small letters its capitals, and changes nothing else", () => {
    expect(placeCase("new delhi")).toBe("New Delhi");
    expect(placeCase("aix-en-provence")).toBe("Aix-en-Provence");
    expect(placeCase("rio de janeiro")).toBe("Rio de Janeiro");
    expect(placeCase("isle of man")).toBe("Isle of Man");
    expect(placeCase("la paz")).toBe("La Paz");
    expect(placeCase("são paulo")).toBe("São Paulo");
    expect(placeCase("São Paulo")).toBe("São Paulo");
    expect(placeCase("Rio de Janeiro")).toBe("Rio de Janeiro");
    expect(placeCase("वाराणसी")).toBe("वाराणसी");
  });
});

describe("days in each place", () => {
  it("takes a day from the longest other place and gives one to the next", () => {
    expect(moveDay([2, 2], 0, 1)).toEqual([3, 1]);
    expect(moveDay([1, 4, 2], 2, 1)).toEqual([1, 3, 3]);
    expect(moveDay([2, 2], 1, -1)).toEqual([3, 1]);
  });
  it("leaves the days alone when there is none to give", () => {
    expect(moveDay([1, 1], 0, 1)).toEqual([1, 1]);
    expect(moveDay([1, 3], 0, -1)).toEqual([1, 3]);
    expect(moveDay([4], 0, 1)).toEqual([4]);
    expect(moveDay([4], 0, -1)).toEqual([4]);
  });
  it("always adds up to the trip", () => {
    let days = [2, 1, 2];
    for (const [i, by] of [[0, 1], [1, 1], [2, -1], [0, -1], [1, -1], [2, 1]] as [number, 1 | -1][]) {
      days = moveDay(days, i, by);
      expect(days.reduce((a, b) => a + b, 0)).toBe(5);
      expect(Math.min(...days)).toBeGreaterThan(0);
    }
  });
  it("shares evenly while nobody has set the days, whatever was done to the places", () => {
    const one = [stay("Kyoto", 5)];
    expect(ds(shareDays([...one, stay("Nara", 1)], 5, false))).toEqual([3, 2]);
    // Added, moved up, one taken out: the odd days used to pile up on one place (1, 3, 1 days became 1 and 4)
    expect(ds(shareDays([stay("Nara", 1), stay("Kyoto", 2), stay("Kobe", 1)], 4, false))).toEqual([2, 1, 1]);
    expect(ds(shareDays([stay("Nara", 1), stay("Kobe", 4)], 6, false))).toEqual([3, 3]);
    // More places than days, then enough days for them
    expect(ds(shareDays([stay("A", 1), stay("B", 1), stay("C", 1)], 2, false))).toEqual([1, 1, 1]);
    expect(ds(shareDays([stay("A", 1), stay("B", 1), stay("C", 1)], 9, false))).toEqual([3, 3, 3]);
  });
  it("keeps what a person set as far as it fits", () => {
    expect(ds(shareDays([stay("Kyoto", 4), stay("Nara", 1), stay("Osaka", 1)], 5, true))).toEqual([3, 1, 1]);
    expect(ds(shareDays([stay("Kyoto", 3), stay("Nara", 1)], 6, true))).toEqual([3, 3]);
    const same = [stay("Kyoto", 3), stay("Nara", 1)];
    expect(shareDays(same, 4, true)).toBe(same);
  });
  it("is never more than a day apart and always adds up when shared evenly", () => {
    for (let n = 1; n <= 7; n++)
      for (let total = n; total <= 60; total++) {
        const days = ds(shareDays(Array.from({ length: n }, (_, i) => stay(`P${i}`, 1 + ((i * 5) % 4))), total, false));
        expect(days.reduce((a, b) => a + b, 0)).toBe(total);
        expect(sharedEvenly(days)).toBe(true);
      }
    expect(sharedEvenly([1, 3])).toBe(false);
    expect(sharedEvenly([])).toBe(true);
  });
  it("says which days they are", () => {
    expect(daysWords(1, 1)).toBe("Day 1");
    expect(daysWords(1, 2)).toBe("Days 1 to 2");
  });
});

describe("calendar", () => {
  it("offers a year back and more ahead, and reaches the month on show", () => {
    const m = calendarMonths("2026-12-28", []);
    expect(m[0]).toEqual([2025, 11]);
    expect(m[m.length - 1]).toEqual([2028, 5]);
    expect(calendarMonths("2026-12-28", ["2019-03-04"])[0]).toEqual([2018, 11]);
    expect(calendarMonths("2026-12-28", ["2031-01-04"]).pop()).toEqual([2031, 3]);
  });
  it("counts a length from the first day", () => {
    expect(lastDay("2026-12-30", 4)).toBe("2027-01-02");
    expect(lastDay("2026-12-30", 1)).toBe("2026-12-30");
  });
});

describe("shortAbout", () => {
  it("keeps what the sight is and drops where it is", () => {
    expect(shortAbout("Buddhist temple in Kyoto, Japan")).toBe("Buddhist temple");
    expect(shortAbout("17th-century castle in the Loire Valley, France")).toBe("17th-century castle");
    expect(shortAbout("mountain near Interlaken")).toBe("Mountain");
    expect(shortAbout("Ancient ruins")).toBe("Ancient ruins");
    expect(shortAbout("")).toBe("");
  });
  it("does not cut a line that has nothing before the place", () => {
    expect(shortAbout("In Kyoto, a shrine")).toBe("In Kyoto, a shrine");
  });
});

describe("daysWithSights", () => {
  const empty = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Day ${i + 1}`, stops: [] }));
  const at = (title: string, lng = 0) => ({ title, at: { lat: 0, lng } });
  const names = (days: { stops: { place: string }[] }[]) => days.map((d) => d.stops.map((s) => s.place));

  it("keeps each place's sights within its own days", () => {
    const stays = [stay("Kyoto", 2), stay("Nara", 1)];
    const days = daysWithSights(empty(3), stays, { kyoto: [at("A"), at("B")], nara: [at("C")] }, "spread");
    expect(names(days)).toEqual([["A"], ["B"], ["C"]]);
  });
  it("puts them on the first day of their place when somebody wants to arrange them", () => {
    const stays = [stay("Kyoto", 2), stay("Nara", 2)];
    const days = daysWithSights(empty(4), stays, { kyoto: [at("A"), at("B")], nara: [at("C")] }, "day1");
    expect(names(days)).toEqual([["A", "B"], [], ["C"], []]);
  });
  it("uses the whole trip for one place, or for a trip that only has a name", () => {
    expect(names(daysWithSights(empty(2), [stay("Goa", 2)], { goa: [at("A"), at("B")] }, "spread"))).toEqual([["A"], ["B"]]);
    expect(names(daysWithSights(empty(2), [], { name: [at("A")] }, "spread"))).toEqual([["A"], []]);
    const none = empty(2);
    expect(daysWithSights(none, [stay("Goa", 2)], {}, "spread")).toBe(none);
  });
});

describe("ownSights", () => {
  const at = (title: string, lat: number) => ({ title, at: { lat, lng: 0 } });
  it("offers a sight once, under the nearer place", () => {
    const places = [{ id: "a", at: { lat: 0, lng: 0 } }, { id: "b", at: { lat: 1, lng: 0 } }];
    const got = ownSights(places, { a: [at("near a", 0.1), at("near b", 0.9)], b: [at("near a", 0.1), at("near b", 0.9), at("only b", 1)] });
    expect(got.a.map((s) => s.title)).toEqual(["near a"]);
    expect(got.b.map((s) => s.title)).toEqual(["near b", "only b"]);
  });
  it("waits for lists that are still on their way", () => {
    const places = [{ id: "a", at: { lat: 0, lng: 0 } }, { id: "b", at: { lat: 1, lng: 0 } }];
    expect(Object.keys(ownSights(places, { a: [at("x", 0.9)] }))).toEqual(["a"]);
    expect(ownSights(places, { a: [at("x", 0.9)] }).a).toHaveLength(1);
  });
});

describe("sightsLine", () => {
  const plan = (...n: number[]) => n.map((k) => ({ stops: Array.from({ length: k }, (_, i) => ({ id: `${i}`, time: "09:00", place: "x", note: "" })) }));
  it("says where the sights are, as they were saved", () => {
    expect(sightsLine(plan(0, 0), true)).toBe("Add stops whenever you like");
    expect(sightsLine(plan(1, 0, 0, 0), true)).toBe("1 sight on day 1");
    expect(sightsLine(plan(0, 0, 1), true)).toBe("1 sight on day 3");
    expect(sightsLine(plan(3, 0), false)).toBe("3 sights on day 1");
    expect(sightsLine(plan(2, 1), true)).toBe("3 sights spread over 2 days");
    expect(sightsLine(plan(2, 1, 0, 1), true)).toBe("4 sights spread over 3 of 4 days");
    expect(sightsLine(plan(2, 0, 1, 0, 1), false)).toBe("4 sights on days 1, 3 and 5");
  });
});

describe("ideas", () => {
  it("are places all over the world, each with its own drawing", () => {
    expect(new Set(TRIP_IDEAS.map((i) => i.country)).size).toBe(TRIP_IDEAS.length);
    expect(TRIP_IDEAS.map((i) => placeScene(i))).toEqual(["island", "palace", "snow", "coast", "desert", "ruins-2"]);
    for (const i of TRIP_IDEAS) expect(Math.abs(i.coords.lat) <= 90 && Math.abs(i.coords.lng) <= 180).toBe(true);
    expect(countryOf("Kyoto Prefecture, Japan")).toBe("Japan");
    expect(countryOf(undefined)).toBe("");
  });
});

it("names a round trip after the places on it, each once", () => {
  expect(autoTripName([{ name: "Jaipur", detail: "India" }, { name: "Agra", detail: "India" }, { name: "Jaipur", detail: "India" }])).toBe("Jaipur and Agra");
});

describe("a place that is typed when somebody presses Next", () => {
  const place = (label: string) => ({ label, detail: "", coords: { lat: 1, lng: 1 }, kind: "place:town" });
  const hits = [{ ...place("Sintra Mountains"), kind: "natural:mountain_range" }, { ...place("Sintra"), coords: { lat: 38.8, lng: -9.38 } }];
  it("is the result of that very name, else the words themselves", () => {
    expect(typedPlace(" sintra ", hits, { name: "Porto" })).toEqual({ name: "Sintra", hit: hits[1], meant: null });
    // An accent is not another place
    expect(typedPlace("malaga", [{ ...place("Málaga"), coords: { lat: 36.72, lng: -4.42 } }], undefined)).toMatchObject({ name: "Málaga", meant: null });
    // Offline, or the first place of all
    expect(typedPlace("Sintra", [], undefined)).toEqual({ name: "Sintra", hit: null, meant: null });
  });
  it("is asked about when it is only the start of one in the list, and never changed without asking", () => {
    expect(typedPlace("Sint", [place("Lisbon"), hits[1], place("Sint Maarten")], { name: "Porto" })).toEqual({ name: "Sint", hit: null, meant: hits[1] });
    expect(typedPlace("zur", [place("Zürich")], undefined)?.meant?.label).toBe("Zürich");
    // Not the start of anything there: as it was typed
    expect(typedPlace("Tara's farm", [place("Tarascon")], undefined)).toEqual({ name: "Tara's farm", hit: null, meant: null });
  });
  it("is not added twice, and a letter is no place", () => {
    expect(typedPlace("porto", [], { name: "Porto" })).toBeNull();
    expect([typedPlace("", hits, undefined), typedPlace(" s ", hits, undefined)]).toEqual([null, null]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import tz from "tz-lookup";
import { sortStops, stopStatuses, tripPhase } from "./dates";
import { dayRoute, mapsDirectionsUrl, mapsName, navigateUrl, wrongPins } from "./geo";
import { liveStop } from "./liveStop";
import { isSettingOff, lastRide, leavingBy } from "./planWords";
import { arrivalMode, isAirport, legMode, travelChip } from "./travel";
import { setZoneLookup, tripMinutes } from "./tripClock";
import { fmtDistance } from "./units";
import { dayLateLine } from "../components/trip/plan/late";
import type { Stop, Trip } from "./types";

let n = 0;
const st = (time: string, place: string, c?: [number, number] | null, x: Partial<Stop> = {}): Stop => ({ id: `s${++n}`, time, place, note: "", coords: c ? { lat: c[0], lng: c[1] } : null, ...x });
const trip = (startDate: string, ...days: Stop[][]) => ({ startDate, days: days.map((stops) => ({ title: "", stops })) }) as unknown as Trip;
const names = (l: Stop[]) => l.map((s) => s.place);
const JFK: [number, number] = [40.6413, -73.7781], LHR: [number, number] = [51.47, -0.4543], HND: [number, number] = [35.549, 139.78], LAX: [number, number] = [33.94, -118.4];
const HYD: [number, number] = [17.385, 78.4867], CHD: [number, number] = [19.834, 79.468], KERALA: [number, number] = [11.75, 75.5];
const NGP: [number, number] = [21.145, 79.087];
const at = (iso: string) => {
  vi.setSystemTime(new Date(iso));
  return new Date(iso);
};

beforeEach(() => {
  vi.useFakeTimers();
  setZoneLookup((c) => tz(c.lat, c.lng));
});
afterEach(() => {
  vi.useRealTimers();
  setZoneLookup(null);
});

describe("a day with a flight in it", () => {
  const pacific = () => trip("2027-01-10", [st("11:00", "Senso-ji temple", [35.7148, 139.7967]), st("17:00", "Haneda Airport", HND), st("09:55", "Los Angeles Airport", LAX), st("13:00", "Lunch, Santa Monica", [34.01, -118.49]), st("19:00", "Dinner")], [st("10:00", "Griffith Observatory", [34.1184, -118.3004])]);

  it("PLN-3: the landing comes after the take-off, and the trip is on", () => {
    const t = pacific();
    const now = at("2027-01-10T11:30:00+09:00");
    expect(names(sortStops(t.days[0].stops))).toEqual(["Senso-ji temple", "Haneda Airport", "Los Angeles Airport", "Lunch, Santa Monica", "Dinner"]);
    expect(tripPhase(t, now)).toEqual({ phase: "live", day: 1 });
    expect(tripMinutes(t, now)).toBe(11 * 60 + 30);
    expect(liveStop(t, now)).toMatchObject({ here: true, stop: { place: "Senso-ji temple" } });
    // Over the sea nobody has landed yet, though it is past 9:55 in Tokyo; then the clock is Los Angeles'
    expect(liveStop(t, at("2027-01-10T20:00:00+09:00"))).toMatchObject({ here: true, stop: { place: "Haneda Airport" } });
    const landed = at("2027-01-10T10:30:00-08:00");
    expect(tripPhase(t, landed)).toEqual({ phase: "live", day: 1 });
    expect(tripMinutes(t, landed)).toBe(10 * 60 + 30);
    expect(liveStop(t, landed)).toMatchObject({ here: true, stop: { place: "Los Angeles Airport" } });
    expect(tripPhase(t, at("2027-01-11T09:00:00-08:00"))).toEqual({ phase: "live", day: 2 });
  });

  it("a pin in the wrong country moves no stop", () => {
    const day = [st("09:00", "Charminar", HYD), st("10:00", "Museum near the airport", [40.7, -74]), st("12:00", "Lunch at Paradise", [17.44, 78.49])];
    expect(names(sortStops(day))).toEqual(["Charminar", "Museum near the airport", "Lunch at Paradise"]);
    expect(names(sortStops([...day, st("14:00", "Hyderabad Airport", [17.24, 78.43])]))[1]).toBe("Museum near the airport");
  });

  it("PLN-4: two airports in a row are a flight, and nobody is late for the landing", () => {
    const day = [st("06:00", "JFK Airport", JFK), st("19:00", "Heathrow Airport", LHR), st("21:00", "Hotel in Paddington", [51.516, -0.176])];
    expect(legMode(day[0], day[1])).toBe("flight");
    expect(legMode(day[1], day[2])).toBeNull();
    at("2027-01-10T06:30:00-05:00");
    expect(dayLateLine(day, dayRoute(day).legs, 390, false)).toBeNull();
    expect(dayRoute(day).suspect).toBe(0);
    // Gatwick to Heathrow is an hour in a car
    expect(legMode(st("09:00", "Gatwick Airport", [51.15, -0.18]), st("12:00", "Heathrow Airport", LHR))).toBeNull();
    expect(isAirport({ place: "Cafe near the airport" })).toBe(false);
  });

  it("PLN-5: after landing the clock is the arrival city's", () => {
    const t = trip("2027-01-10", [st("07:00", "Leave the flat, London", [51.51, -0.12], { done: true }), st("10:00", "Heathrow Airport", LHR, { done: true }), st("13:30", "JFK Airport", JFK, { done: true }), st("16:00", "Hotel in Midtown", [40.754, -73.984]), st("19:00", "Broadway show", [40.759, -73.985])], [st("09:00", "Central Park", [40.78, -73.96])]);
    const now = at("2027-01-10T14:30:00-05:00");
    expect(tripMinutes(t, now)).toBe(14 * 60 + 30);
    expect(liveStop(t, now)).toMatchObject({ here: false, wait: 90, stop: { place: "Hotel in Midtown" } });
    // Midnight in London is no new day in New York
    expect(tripPhase(t, at("2027-01-10T20:00:00-05:00"))).toEqual({ phase: "live", day: 1 });
    // In the air: London's clock says 5 PM, and JFK at 1:30 PM is still to come
    const air = at("2027-01-10T17:00:00Z");
    expect(stopStatuses(t, 1, { ...t.days[0], stops: sortStops(t.days[0].stops) }, air)).toEqual(["completed", "now", "upcoming", "upcoming", "upcoming"]);
    expect(liveStop({ ...t, days: [{ ...t.days[0], stops: t.days[0].stops.map((s, i) => ({ ...s, done: i < 2 })) }] }, air)).toMatchObject({ stop: { place: "JFK Airport" }, wait: 90 });
  });

  it("the train to Paris changes the clock too", () => {
    const t = trip("2027-01-10", [st("09:30", "St Pancras International station", [51.531, -0.126]), st("12:50", "Gare du Nord", [48.881, 2.355]), st("15:00", "Louvre Museum", [48.8606, 2.3376])]);
    expect(tripMinutes(t, at("2027-01-10T13:00:00Z"))).toBe(14 * 60);
  });
});

describe("km that are true", () => {
  const road = (pin: [number, number] | null) => [st("04:00", "Leave Nagpur", NGP), st("06:45", "Warora checkpost", pin), st("09:15", "Chandrapur, parking", CHD)];

  it("PLN-1: says how many places have no pin, and counts no meal among them", () => {
    const r = dayRoute([...road([20.12, 79.31]), st("13:30", "Leave for Asifabad"), st("17:30", "Asifabad check-in"), st("20:00", "Dinner, rest")]);
    expect(r.unpinned).toBe(2);
    expect(dayRoute(road(NGP)).unpinned).toBe(0);
  });

  it("PLN-2, 24, 32: one wrong pin takes no road out of the day, and is one pin to check", () => {
    const day = road(KERALA);
    const r = dayRoute(day);
    expect(r.km).toBeGreaterThan(150);
    expect(r.km).toBe(dayRoute(road(null)).km);
    expect(r.wrong).toEqual([day[1].id]);
    // The first stop of the day can be the wrong one
    const city = [st("09:00", "Hotel Taj", [11, 75]), st("10:00", "Golconda Fort", [17.38, 78.4]), st("11:00", "Salar Jung Museum", [17.36, 78.47])];
    expect([...wrongPins(city)]).toEqual([0]);
  });

  it("PLN-34: a note about an airport, or 'railway station' in a name, hides no wrong pin", () => {
    const day = (note: string, place = "Biryani lunch") => [st("09:00", "Charminar", HYD), st("11:00", place, [28.6, 77.2], { note }), st("11:30", "Salar Jung Museum", [17.36, 78.47])];
    expect(dayRoute(day("near the airport")).suspect).toBe(1);
    expect(dayRoute([st("09:00", "Hotel", HYD), st("10:00", "Railway station", [40.7, -74]), st("10:30", "Charminar", [17.36, 78.47])]).suspect).toBe(1);
    // Real ones stand
    expect(dayRoute([st("09:00", "Hyderabad Airport", [17.24, 78.43]), st("12:00", "Delhi Airport", [28.55, 77.1])]).suspect).toBe(0);
    expect(dayRoute([st("06:00", "New Delhi railway station", [28.64, 77.22]), st("14:00", "Varanasi Junction", [25.33, 82.99])]).suspect).toBe(0);
  });
});

describe("words", () => {
  it("PLN-6, 33: Google is asked for a town and the way there, never for 'Leave for Asifabad' or 'Dinner, rest'", () => {
    expect(["Leave for Asifabad", "Leave Nagpur", "To Nashik", "Asifabad — check-in", "Lunch at Kashi Chat Bhandar", "Drive to Goa"].map((place) => mapsName({ place }))).toEqual(["Asifabad", "Nagpur", "Nashik", "Asifabad", "Kashi Chat Bhandar", "Goa"]);
    for (const place of ["Dinner, rest", "Lunch", "Sleep early", "Breakfast", "Tea stop on the way"]) expect(navigateUrl({ place, coords: null })).toBeNull();
    expect(navigateUrl({ place: "x", coords: { lat: 1, lng: 2 } })).toBe("https://www.google.com/maps/dir/?api=1&destination=1%2C2");
    expect(mapsDirectionsUrl({ place: "Lunch", coords: null }, { place: "Leave for Asifabad", coords: null })).toBe("https://www.google.com/maps/dir/?api=1&destination=Asifabad&travelmode=driving");
    expect(mapsDirectionsUrl({ place: "Fort", coords: null }, { place: "Dinner, rest", coords: null })).toBeNull();
  });

  it("PLN-8: a street and a club are no train and no flight", () => {
    const by = (place: string) => leavingBy({ place });
    expect(["Hanoi Train Street", "The Flight Club", "Train museum", "Bus stand tea", "Boat Club"].map(by)).toEqual([null, null, null, null, null]);
    expect(["Train home", "Morning train", "Rajdhani train 12301", "Flight AI 101", "Train to Agra Cantt station", "Fly home", "Train Vande Bharat", "Flight"].map(by)).toEqual(["train", "train", "train", "flight", "train", "flight", "train", "flight"]);
    expect(lastRide([st("15:00", "Hanoi Train Street")])).toBeNull();
  });

  it("PLN-12: rides in Spanish, French, German, Italian and Portuguese", () => {
    const mode = (place: string) => arrivalMode({ place });
    expect(["Vuelo a Palma", "Vol pour Nice", "Flug nach Wien", "Volo per Roma", "Voo para Lisboa"].map(mode)).toEqual(Array(5).fill("flight"));
    expect(["Train à Lyon", "Zug nach Lyon", "Tren a Sevilla", "Treno per Milano"].map(mode)).toEqual(Array(4).fill("train"));
    expect(["Ferry a Formentera", "Fähre nach Texel", "Traghetto per Capri"].map(mode)).toEqual(Array(3).fill("boat"));
    expect(["Volcano a day trip", "Zugspitze", "Tren turístico", "Vol-au-vent bakery"].map(mode)).toEqual(Array(4).fill(null));
  });

  it("PLN-43: city rides and taxi apps are ways to travel", () => {
    const mode = (text: string) => travelChip([{ text, tone: "indigo" }])?.mode;
    expect(["Tram", "Subway", "Cable car", "🚇 Tube"].map(mode)).toEqual(Array(4).fill("train"));
    expect(["Tuk-tuk", "tuk tuk", "Uber", "Grab"].map(mode)).toEqual(Array(4).fill("drive"));
  });

  it("PLN-35: once it is time, 'Leave Nagpur' is behind the group", () => {
    expect(["Leave Nagpur", "Depart from hotel", "Set off for Pune", "Leave for Asifabad"].every((place) => isSettingOff({ place }))).toBe(true);
    expect(["Departure lounge", "Leaven Bakery", "Start"].some((place) => isSettingOff({ place }))).toBe(false);
    const t = trip("2026-12-28", [st("04:00", "Leave Nagpur", NGP), st("06:45", "Warora checkpost", [20.12, 79.31]), st("09:15", "Chandrapur", CHD)]);
    expect(liveStop(t, at("2026-12-28T04:05:00+05:30"))).toMatchObject({ here: true, stop: { place: "Leave Nagpur" } });
    const later = at("2026-12-28T05:30:00+05:30");
    expect(liveStop(t, later)).toMatchObject({ here: false, wait: 75, stop: { place: "Warora checkpost" } });
    // Half the way is behind it, so it is not told that it is late
    expect(dayLateLine(t.days[0].stops, dayRoute(t.days[0].stops).legs, 330, false)?.tone).toBe("ok");
  });

  it("PLN-45: distances have the figures of the times beside them", () => {
    for (const l of ["bn-BD", "ar-EG", "fa-IR", "mr-IN"]) expect((12.5).toLocaleString(l, { numberingSystem: "latn" })).toMatch(/^12[.,]5$/);
    expect(fmtDistance(1234)).toBe("1,234\u00a0km");
  });
});

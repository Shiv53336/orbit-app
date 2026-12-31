import { describe, expect, it } from "vitest";
import { dayClimb, dayHeights, dayLines, dayTotals, heldKm, metresToLine, onTheWay, spotOn, tripTotals } from "./dayNumbers";
import { dayRoute, fmtKm, fmtRoute } from "./geo";
import { encodePolyline, roadKey } from "./roads";
import { encodeHeights } from "./track";
import type { DayTrack } from "./track";
import type { Day, Stop } from "./types";

const PHAKDING = { lat: 27.7402, lng: 86.7128 };
const MONJO = { lat: 27.7722, lng: 86.7227 };
const NAMCHE = { lat: 27.8069, lng: 86.714 };
const KTM = { lat: 27.7172, lng: 85.324 };
const RAMECHHAP = { lat: 27.394, lng: 86.0614 };

const stop = (id: string, time: string, place: string, coords: Stop["coords"], extra: Partial<Stop> = {}): Stop => ({ id, time, place, note: "", coords, ...extra });
const name = (s: Stop) => s.place;
const a = stop("p", "08:00", "Phakding", PHAKDING);
const m = stop("m", "11:00", "Trek to Monjo", MONJO);
const n = stop("n", "15:00", "Trek to Namche Bazaar", NAMCHE);
const track: DayTrack = { line: encodePolyline([PHAKDING, { lat: 27.756, lng: 86.719 }, MONJO, NAMCHE]), ele: encodeHeights([2610, 2700, 2840, 3440]), km: 11, up: 870, down: 40 };
const day = (stops: Stop[], extra: Partial<Day> = {}): Day => ({ title: "", stops, ...extra });
const routed = (from: Stop, to: Stop, m: number, profile: string, up: number, down: number): Stop => ({
  ...from,
  road: { key: roadKey(from, to), km: m / 1000, minutes: 100, kind: "hike", line: encodePolyline([from.coords!, to.coords!]), m, up, down, profile },
});

describe("the organiser's own track on a day", () => {
  it("is drawn instead of the router's line, as a solid line", () => {
    const lines = dayLines(day([a, m, n], { track }));
    expect(lines).toHaveLength(1);
    expect(lines[0].dashed).toBe(false);
    expect(lines[0].line).toHaveLength(4);
    // without it: one dashed line per walk
    expect(dayLines(day([a, m, n])).map((l) => l.dashed)).toEqual([true, true]);
  });

  it("leaves the drive to the trailhead and a flight as they were", () => {
    const d = day([stop("k", "05:00", "Kathmandu", KTM), stop("r", "06:00", "Drive to Ramechhap", RAMECHHAP), stop("f", "08:00", "Fly to Phakding", PHAKDING), { ...m }, { ...n }], { track });
    const lines = dayLines(d);
    expect(lines).toHaveLength(3); // the track, the drive, the flight
    expect(lines[0].line).toHaveLength(4);
    const total = dayTotals(d);
    const [drive, flight] = dayRoute(d.stops).legs;
    expect(total.km).toBeCloseTo(11 + drive!.km + flight!.km, 0);
    // the flight's time is only a guess, so the day shows no hours
    expect(total.travelMinutes).toBe(0);
    expect(total.aboutMinutes).toBeUndefined();
  });

  it("gives the day its distance, and hours by the walking rule marked as about", () => {
    const t = dayTotals(day([a, m, n], { track }));
    expect(t.km).toBe(11);
    expect(t.estimated).toBe(false);
    expect(t.travelMinutes).toBe(0);
    // 11 km at 4 km/h and 830 m up: about four hours
    expect(t.aboutMinutes).toBeGreaterThan(220);
    expect(t.aboutMinutes).toBeLessThan(270);
    expect(fmtRoute(t, "km")).toMatch(/^11\u00a0km · about 4h/);
  });

  it("uses the recording's hours when it has them, still as about, and the organiser's own time before both", () => {
    expect(dayTotals(day([a, m, n], { track: { ...track, minutes: 340 } })).aboutMinutes).toBe(340);
    const own = [{ ...a, legTime: { minutes: 180, toStopId: "m" } }, { ...m, legTime: { minutes: 180, toStopId: "n" } }, n];
    const t = dayTotals(day(own, { track: { ...track, minutes: 340 } }));
    expect(t.travelMinutes).toBe(360);
    expect(t.aboutMinutes).toBeUndefined();
  });

  it("counts in the trip's total", () => {
    const trip = { days: [day([a, m, n], { track }), day([])] };
    expect(tripTotals(trip)).toMatchObject({ km: 11, stops: 3, travelMinutes: 0 });
    expect(tripTotals({ days: [day([a, m])] }).km).toBeGreaterThan(0);
  });
});

describe("the height graph", () => {
  it("runs along the track, with its ends named by the stops there", () => {
    const h = dayHeights(day([a, m, n], { track }), name)!;
    expect(h).toMatchObject({ from: "track", startName: "Phakding", endName: "Trek to Namche Bazaar" });
    expect(h.profile.h).toEqual([2610, 2700, 2840, 3440]);
    expect(dayClimb(day([a, m, n], { track }))).toEqual({ up: 870, down: 40 });
  });

  it("joins walks a server routed one after the other", () => {
    const stops = [routed(a, m, 4000, "0,2610;4000,2840", 250, 20), routed(m, n, 6000, "0,2840;6000,3440", 620, 20), n];
    const h = dayHeights(day(stops), name)!;
    expect(h.from).toBe("route");
    expect(h.profile).toEqual({ d: [0, 4000, 10000], h: [2610, 2840, 3440] });
    expect([h.startName, h.endName]).toEqual(["Phakding", "Trek to Namche Bazaar"]);
    expect(dayClimb(day(stops))).toEqual({ up: 870, down: 40 });
    // the marker on the map: the start, the end, and a place on the way
    expect(spotOn(h, 0)!.lat).toBeCloseTo(PHAKDING.lat, 4);
    expect(spotOn(h, 10000)!.lat).toBeCloseTo(NAMCHE.lat, 4);
    expect(spotOn(h, 5000)!.lat).toBeGreaterThan(27.77);
  });

  it("there is none for a drive, a straight-line guess or a track with no heights", () => {
    expect(dayHeights(day([a, m, n]), name)).toBeNull();
    expect(dayHeights(day([a, m, n], { track: { line: track.line, km: 11 } }), name)).toBeNull();
    expect(dayClimb(day([stop("x", "09:00", "Hotel", KTM), stop("y", "11:00", "Drive to Ramechhap", RAMECHHAP)]))).toBeNull();
  });
});

describe("where I am on the way", () => {
  const h = dayHeights(day([a, m, n], { track }), name)!;
  it("says what comes next and how long it takes by the walking rule", () => {
    const w = onTheWay(h, { lat: 27.756, lng: 86.7192 })!;
    expect(w.at).toBeGreaterThan(1700);
    expect(w.at).toBeLessThan(2100);
    expect(w.next).toMatchObject({ name: "Trek to Monjo" });
    expect(w.next!.metres).toBeGreaterThan(1500);
    expect(w.next!.minutes).toBeGreaterThan(30);
  });
  it("nothing for someone who is not on the path, and nothing next at the end", () => {
    expect(onTheWay(h, KTM)).toBeNull();
    expect(onTheWay(h, NAMCHE)).toMatchObject({ next: null });
  });
});

it("measures from a point to the line between two far points, not only to its corners", () => {
  expect(metresToLine({ lat: 27.5, lng: 86.001 }, [{ lat: 27, lng: 86 }, { lat: 28, lng: 86 }])).toBeLessThan(110);
});

describe("a distance whose road is being fetched", () => {
  it("keeps the place of the one that comes, without being shown", () => {
    const guess = { km: 46, estimated: true };
    const waiting = heldKm(guess, true);
    expect(waiting).toEqual({ km: 46, estimated: false, wait: true });
    // As wide as the road's own answer of about that length, so no line is added or taken away
    expect(fmtKm(waiting.km, waiting.estimated, "km")).toHaveLength(fmtKm(51, false, "km").length);
  });
  it("is shown when it is known, or when no road is coming", () => {
    expect(heldKm({ km: 51, estimated: false }, true)).toEqual({ km: 51, estimated: false, wait: false });
    expect(heldKm({ km: 46, estimated: true }, false)).toEqual({ km: 46, estimated: true, wait: false });
  });
});

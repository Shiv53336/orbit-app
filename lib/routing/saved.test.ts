import { afterEach, describe, expect, it, vi } from "vitest";
import { copyPlan } from "../agency";
import { dayRoute, fmtLeg, legBetween, legTimeKnown, tripRoute, typedLegMinutes } from "../geo";
import { applyRoads, chainUrl, dayLegs, dayLine, encodePolyline, fetchChain, missingChains, roadFor, roadKey, routerFrom, type Router } from "../roads";
import type { Day, RoadLeg, Stop } from "../types";
import { savedLeg } from "./engine";

/**
 * How routed legs live with the trip: which legs are sent to which server, when a saved leg still
 * counts, and how the organiser's own time for a leg overrules what Orbit worked out.
 */

const KTM = { lat: 27.6966, lng: 85.3591 };
const LUKLA = { lat: 27.6869, lng: 86.7298 };
const PHAKDING = { lat: 27.7402, lng: 86.7128 };
const MONJO = { lat: 27.7711, lng: 86.7226 };
const NAMCHE = { lat: 27.8069, lng: 86.714 };

const stop = (id: string, time: string, place: string, coords: Stop["coords"], extra: Partial<Stop> = {}): Stop => ({ id, time, place, note: "", coords, ...extra });
const day = (stops: Stop[]): Day => ({ title: "", stops });

const hotel = stop("h", "05:00", "Hotel in Kathmandu", KTM);
const fly = stop("f", "06:30", "Fly to Lukla (2,860m)", LUKLA);
const phakding = stop("p", "11:00", "Trek to Phakding (2,610m)", PHAKDING);
const monjo = stop("m", "13:00", "Trek to Monjo (2,835m)", MONJO);
const namche = stop("n", "17:00", "Trek to Namche Bazaar (3,440m)", NAMCHE);
const lodge = stop("l", "17:30", "Lodge", { lat: 27.8075, lng: 86.7148 });

const VALHALLA: Router = routerFrom("valhalla+https://routes.example.com", "k");
const OSRM: Router = routerFrom("");

const trek = (a: Stop, b: Stop, extra: Partial<RoadLeg> = {}): RoadLeg => ({ ...savedLeg(a, b, { line: [a.coords!, b.coords!], metres: 6700, seconds: 6000, climb: 610, descent: 5 }, "hike", "valhalla"), ...extra });

describe("the router setting", () => {
  it("knows Valhalla and OpenRouteService, and carries the key", () => {
    expect(routerFrom("valhalla+https://routes.example.com/", " k ")).toEqual({ kind: "valhalla", url: "https://routes.example.com", key: "k" });
    expect(routerFrom("ors+https://api.openrouteservice.org", "abc")).toEqual({ kind: "ors", url: "https://api.openrouteservice.org", key: "abc" });
    expect(routerFrom("VALHALLA+https://routes.example.com")).toEqual({ kind: "valhalla", url: "https://routes.example.com" });
  });

  it("never sends the key to the default public server", () => {
    expect(routerFrom("", "k")).toEqual({ kind: "osrm", url: "https://router.project-osrm.org" });
    expect(routerFrom("nonsense", "k").key).toBeUndefined();
  });
});

describe("what is sent to which server", () => {
  const trekDay = [day([hotel, fly, phakding, monjo, namche, lodge])];

  it("the car-only server is asked for the drive and nothing on foot, as before", () => {
    const chains = missingChains(trekDay, OSRM);
    expect(chains.map((c) => [c.kind, c.stops.map((s) => s.id)])).toEqual([["drive", ["n", "l"]]]);
    expect(chains[0].key).toBe(roadKey(namche, lodge) + ";l");
  });

  it("a server that routes on foot is also asked for the trek, as one chain; the flight is never sent", () => {
    const chains = missingChains(trekDay, VALHALLA);
    expect(chains.map((c) => [c.kind, c.stops.map((s) => s.id)])).toEqual([
      ["hike", ["f", "p", "m", "n"]],
      ["drive", ["n", "l"]],
    ]);
    expect(chains[0].key.endsWith(";hike")).toBe(true);
    expect(chainUrl(chains[0].stops, VALHALLA)).toBe("https://routes.example.com/route");
  });

  it("a town walk and a trek are separate chains", () => {
    const stops = [stop("a", "09:00", "Hawa Mahal", { lat: 26.9239, lng: 75.8267 }), stop("b", "10:00", "Walk to City Palace", { lat: 26.9258, lng: 75.8237 }), stop("c", "12:00", "Trek to Nahargarh", { lat: 26.9373, lng: 75.8155 })];
    expect(missingChains([day(stops)], VALHALLA).map((c) => [c.kind, c.stops.map((s) => s.id)])).toEqual([
      ["walk", ["a", "b"]],
      ["hike", ["b", "c"]],
    ]);
  });

  it("nothing is asked once every leg has its saved route", () => {
    const saved = [{ ...fly, road: trek(fly, phakding) }, { ...phakding, road: trek(phakding, monjo) }, { ...monjo, road: trek(monjo, namche) }, namche];
    expect(missingChains([day([hotel, ...saved])], VALHALLA)).toEqual([]);
  });
});

describe("when a saved leg still counts", () => {
  it("only for the same two places and the same way of travelling", () => {
    const a = { ...phakding, road: trek(phakding, namche) };
    expect(roadFor(a, namche)?.kind).toBe("hike");
    // the next stop moved
    expect(roadFor(a, { ...namche, coords: MONJO })).toBeNull();
    // the plan no longer says it is a trek: the path is not the road
    expect(roadFor(a, { ...namche, place: "Namche Bazaar" })).toBeNull();
    // and a road saved for a drive is not the shape of a trek
    const drive: RoadLeg = { key: roadKey(phakding, namche), km: 40, minutes: 90, line: encodePolyline([PHAKDING, NAMCHE]) };
    expect(roadFor({ ...phakding, road: drive }, namche)).toBeNull();
    expect(missingChains([day([{ ...phakding, road: drive }, namche])], VALHALLA)).toHaveLength(1);
  });

  it("a road saved by an older version of the app (no kind) is still a drive", () => {
    const a = stop("a", "09:00", "Hotel", PHAKDING);
    const b = stop("b", "10:00", "Viewpoint", NAMCHE);
    const old: RoadLeg = { key: roadKey(a, b), km: 12, minutes: 40, line: encodePolyline([PHAKDING, MONJO, NAMCHE]) };
    expect(roadFor({ ...a, road: old }, b)).toEqual(old);
    expect(legBetween({ ...a, road: old }, b)).toMatchObject({ km: 12, minutes: 40, estimated: false, road: true });
  });

  it("is saved onto the stop it starts from, and not onto a leg that changed meanwhile", () => {
    const days = [day([phakding, namche])];
    const done = applyRoads(days, [{ stopId: "p", road: trek(phakding, namche) }]);
    expect(done[0].stops[0].road?.kind).toBe("hike");
    const changed = [day([phakding, { ...namche, place: "Drive to Namche Bazaar" }])];
    expect(applyRoads(changed, [{ stopId: "p", road: trek(phakding, namche) }])[0]).toBe(changed[0]);
  });

  it("the map follows the saved path, still dashed", () => {
    const path = trek(phakding, namche, { line: encodePolyline([PHAKDING, MONJO, NAMCHE]) });
    const [leg] = dayLegs([{ ...phakding, road: path }, namche]);
    expect([leg.mode, leg.dashed, leg.line.length]).toEqual(["walk", true, 3]);
    expect(dayLine([{ ...phakding, road: path }, namche])).toHaveLength(3);
    expect(dayLegs([phakding, namche])[0].line).toHaveLength(2);
  });
});

describe("a walk or trek in the day's numbers", () => {
  it("uses the routed path: real km, the walking rule's time, the climb", () => {
    const leg = legBetween({ ...phakding, road: trek(phakding, namche) }, namche)!;
    expect(leg).toMatchObject({ km: 6.7, estimated: false, road: true, mode: "walk", up: 610, down: 5 });
    // 6.7 km at 4 km/h + 610 m at 600 m an hour
    expect(leg.minutes).toBe(160);
    expect(legTimeKnown(leg)).toBe(true);
    expect(fmtLeg(leg, "km")).toBe("6.7\u00a0km · about 2h 40m");
  });

  it("with no route, a trek's guess still counts the climb the plan gives", () => {
    const flat = legBetween(stop("a", "08:00", "Camp", PHAKDING), stop("b", "14:00", "Trek to the ridge", NAMCHE))!;
    const climbing = legBetween(phakding, namche)!;
    expect(climbing.estimated).toBe(true);
    expect(climbing.km).toBe(flat.km);
    // 830 m up is about 1 h 25 min more than the same way on the flat
    expect(climbing.minutes - flat.minutes).toBe(85);
  });
});

describe("the organiser's own time for a leg", () => {
  const six = { ...phakding, legTime: { minutes: 360, toStopId: "n" } };

  it("overrules the guess, and can be shown", () => {
    const leg = legBetween(six, namche)!;
    expect(leg).toMatchObject({ minutes: 360, timeTyped: true, estimated: true });
    expect(legTimeKnown(leg)).toBe(true);
    expect(fmtLeg(leg, "km")).toMatch(/· 6h$/);
  });

  it("overrules a routed time and a typed drive", () => {
    expect(legBetween({ ...six, road: trek(phakding, namche) }, namche)).toMatchObject({ km: 6.7, minutes: 360, estimated: false });
    expect(legBetween({ ...six, legOverride: { km: 11, minutes: 300, toStopId: "n" } }, namche)).toMatchObject({ km: 11, minutes: 360 });
  });

  it("is in every total", () => {
    const stops = [six, namche, lodge];
    const without = dayRoute([phakding, namche, lodge]);
    const withOwn = dayRoute(stops);
    expect(withOwn.minutes - without.minutes).toBe(360 - legBetween(phakding, namche)!.minutes);
    expect(withOwn.travelMinutes).toBe(withOwn.minutes);
    expect(tripRoute({ days: [day(stops)] }, (s) => s).minutes).toBe(withOwn.minutes);
  });

  it("is dropped once another stop comes in between, and a trip without it opens as before", () => {
    expect(typedLegMinutes(six, monjo)).toBeNull();
    expect(legBetween(six, monjo)?.timeTyped).toBeUndefined();
    expect(typedLegMinutes(phakding, namche)).toBeNull();
    expect(typedLegMinutes({ legTime: { minutes: 45 } }, namche)).toBe(45);
    expect(typedLegMinutes({ legTime: { minutes: 0 } }, namche)).toBeNull();
    expect(typedLegMinutes({ legTime: null }, namche)).toBeNull();
  });
});

describe("a plan copied for new dates", () => {
  it("keeps the organiser's own leg time, pointed at the copied stop", () => {
    const { days, ids } = copyPlan([day([{ ...phakding, legTime: { minutes: 360, toStopId: "n" } }, namche])]);
    const [a, b] = days[0].stops;
    expect(a.legTime).toEqual({ minutes: 360, toStopId: ids.get("n") });
    expect(typedLegMinutes(a, b)).toBe(360);
  });
});

describe("asking the server for a chain", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns legs ready to save", async () => {
    const reply = { trip: { status: 0, legs: [{ summary: { length: 12.4, time: 1500 }, shape: encodePolyline([NAMCHE, lodge.coords!], 6) }] } };
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      return new Response(JSON.stringify(reply), { status: 200 });
    });
    const roads = await fetchChain([namche, lodge], undefined, routerFrom("valhalla+https://one.example.com"));
    expect(seen).toEqual(["https://one.example.com/route"]);
    expect(roads).toEqual([{ stopId: "n", road: { key: roadKey(namche, lodge), km: 12, minutes: 25, line: encodePolyline([NAMCHE, lodge.coords!]), by: "valhalla", m: 12_400, s: 1500 } }]);
  });

  it("throws 'could not route' in plain words when there is no route, so nothing made up is saved", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error_code: 442, error: "No path could be found for input" }), { status: 400 }));
    await expect(fetchChain([namche, lodge], undefined, routerFrom("valhalla+https://two.example.com"))).rejects.toThrow("No route found between these places. (442 No path could be found for input)");
  });
});

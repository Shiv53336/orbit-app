import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlaceHit } from "../geo";
import type { LatLng } from "../types";

const search = vi.fn();
vi.mock("../geo", async (orig) => ({ ...(await orig<typeof import("../geo")>()), searchPlaces: (...a: unknown[]) => search(...a) }));

import { matchPins, onRoute, simplerName, townsOf, type PinQuery } from "./pins";

const at = (lat: number, lng: number) => ({ lat, lng });
const hit = (label: string, kind: string, area: string, coords: LatLng): PlaceHit => ({ label, kind, area, detail: area, coords });

const PUNE = hit("Pune", "place:city", "Pune, Maharashtra, India", at(18.52, 73.855));
const PUNE_AIRPORT = hit("Pune Airport", "aeroway:aerodrome", "Pune, Maharashtra, India", at(18.5793, 73.9089));
const DXB = hit("Dubai International Airport", "aeroway:aerodrome", "Dubai, United Arab Emirates", at(25.2532, 55.3657));
const BURJ = hit("Burj Khalifa", "tourism:attraction", "Dubai, United Arab Emirates", at(25.1972, 55.2744));
const CHANDRAPUR = hit("Chandrapur", "place:town", "Chandrapur Taluka, Maharashtra, India", at(19.835, 79.473));

/** Answers each search from a table of query → hits. One near a town answers only what stands there. */
async function pins(queries: PinQuery[], table: Record<string, PlaceHit[]>, start: LatLng | null = null) {
  search.mockImplementation(async (text: string, _near: unknown, _signal: unknown, opts: { within?: { at: LatLng } } = {}) =>
    (table[text] ?? []).filter((h) => !opts.within || (Math.abs(h.coords.lat - opts.within.at.lat) < 0.4 && Math.abs(h.coords.lng - opts.within.at.lng) < 0.4)),
  );
  const out: Record<string, LatLng | null> = {};
  const towns: Record<string, string | undefined> = {};
  await matchPins(queries, start, (key, coords, _unsure, town) => {
    out[key] = coords;
    towns[key] = town;
  });
  return { ...out, towns } as Record<string, LatLng | null> & { towns: Record<string, string | undefined> };
}
const q = (key: string, query: string, place = query.split(",")[0]): PinQuery => ({ key, query, place });

afterEach(() => search.mockReset());

describe("pins for an imported plan", () => {
  it("a long hop is followed: after the flight every stop still gets its pin", async () => {
    const out = await pins([q("cab", "Pune Airport, Pune, Maharashtra"), q("land", "Dubai International Airport, Dubai"), q("burj", "Burj Khalifa, Dubai")], {
      "Pune Airport, Pune, Maharashtra": [PUNE_AIRPORT],
      "Dubai International Airport, Dubai": [DXB],
      "Burj Khalifa, Dubai": [BURJ],
    });
    expect([out.cab, out.land, out.burj]).toEqual([PUNE_AIRPORT.coords, DXB.coords, BURJ.coords]);
  });

  it("the namesake in another state loses, even when the map lists it first", async () => {
    const kerala = hit("Warora", "place:village", "Ottappalam, Kerala, India", at(10.752, 76.324));
    const maharashtra = hit("Warora", "place:village", "Bhadravati taluka, Maharashtra, India", at(20.133, 79.358));
    const like = hit("Warula", "place:village", "Hinganghat taluka, Maharashtra, India", at(20.333, 78.759));
    const out = await pins([q("m", "Warora, Maharashtra, India")], { "Warora, Maharashtra, India": [kerala, like, maharashtra] }, at(21.12, 79.07));
    expect(out.m).toEqual(maharashtra.coords);
  });

  it("a place whose name says something else is no hit", async () => {
    const out = await pins([q("t", "Mahakali Temple, Chandrapur, Maharashtra, India")], {
      "Mahakali Temple, Chandrapur, Maharashtra, India": [hit("Chandrapur Bus Stop", "highway:bus_stop", "Chandrapur, Maharashtra, India", at(19.84, 79.47))],
      "Chandrapur, Maharashtra, India": [CHANDRAPUR],
    });
    expect(out.t).toEqual(CHANDRAPUR.coords);
    expect(out.towns.t).toBe("Chandrapur");
  });

  it("looks again by name alone round the town, before it settles for the town", async () => {
    const temple = hit("Sri Mahakali Temple", "amenity:place_of_worship", "Chandrapur, Maharashtra, India", at(19.834, 79.468));
    const out = await pins([q("t", "Mahakali Temple, Chandrapur, Maharashtra, India")], {
      "Chandrapur, Maharashtra, India": [CHANDRAPUR],
      "Mahakali Temple": [hit("Mahakali Temple", "amenity:place_of_worship", "Hampi, Karnataka, India", at(15.33, 76.46)), temple],
    });
    expect(out.t).toEqual(temple.coords);
    expect(out.towns.t).toBeUndefined();
  });

  it("a town is its own dot, not a street or a station with its name", async () => {
    const out = await pins([q("k", "Karimnagar, Maharashtra, India")], {
      "Karimnagar, Maharashtra, India": [
        hit("Karimnagar Road", "highway:trunk", "Maharashtra, India", at(18.66, 78.6)),
        hit("Karimnagar", "railway:station", "Maharashtra, India", at(18.212, 79.429)),
        hit("Karimnagar", "place:city", "Karimnagar Taluka, Maharashtra, India", at(18.235, 79.422)),
      ],
    });
    expect(out.k).toEqual(at(18.235, 79.422));
  });

  it("the way home matches the first part of the route again", async () => {
    const out = await pins([q("pune", "Pune Airport, Pune, Maharashtra"), q("dxb", "Dubai International Airport, Dubai"), q("home", "Pune Airport, Pune")], {
      "Pune Airport, Pune, Maharashtra": [PUNE_AIRPORT],
      "Dubai International Airport, Dubai": [DXB],
      "Pune Airport, Pune": [PUNE_AIRPORT],
    });
    expect(out.home).toEqual(PUNE_AIRPORT.coords);
  });

  it("onRoute takes the hit nearest the last pin among those within reach of any pin", () => {
    expect(onRoute([PUNE, DXB, BURJ], BURJ.coords, [PUNE.coords, BURJ.coords])).toEqual(BURJ);
    expect(onRoute([hit("x", "", "", at(51.5, -0.12))], DXB.coords, [PUNE.coords, DXB.coords])).toBeUndefined();
  });
});

describe("stops with nothing but a name", () => {
  const AKOT = hit("Rampur", "place:village", "Akot Taluka, Maharashtra, India", at(17.955, 78.765));
  const RAMPUR = hit("Rampur", "place:town", "Rampur taluka, Maharashtra, India", at(19.64, 78.735));
  const AKOLA = hit("Akola", "place:city", "Akola Taluka, Maharashtra, India", at(18.438, 78.207));
  const NAGPUR = hit("Nagpur", "place:city", "Nagpur, Maharashtra, India", at(21.12, 79.074));

  it("of a dozen Rampurs, the one on the day's way", async () => {
    const out = await pins([{ key: "a", query: "Rampur — lunch", place: "Rampur — lunch", around: ["Akola", "Rampur", "Nagpur"] }], { Akola: [AKOLA], Rampur: [AKOT, RAMPUR], Nagpur: [NAGPUR] }, at(17.56, 78.2));
    expect(out.a).toEqual(RAMPUR.coords);
  });

  it("meals and rest are never asked for", async () => {
    const out = await pins([{ key: "l", query: "Lunch", place: "Lunch" }, { key: "d", query: "Dinner, rest", place: "Dinner, rest" }], {});
    expect([out.l, out.d]).toEqual([null, null]);
    expect(search).not.toHaveBeenCalled();
  });

  it("setting off is where the stop before was; a trek's end is where it goes", async () => {
    const PHAKDING = hit("Phakding", "place:village", "Solukhumbu, Nepal", at(27.74, 86.713));
    const LUKLA = hit("Lukla", "place:town", "Solukhumbu, Nepal", at(27.687, 86.731));
    const out = await pins(["Lukla", "Leave for Phakding", "Trek to Phakding"].map((s) => ({ key: s, query: s, place: s, around: ["Lukla", "Phakding"] })), { Lukla: [LUKLA], Phakding: [PHAKDING] });
    expect(out["Leave for Phakding"]).toEqual(LUKLA.coords);
    expect(out["Trek to Phakding"]).toEqual(PHAKDING.coords);
  });

  it("a common name far from the trip stays without a pin", async () => {
    const out = await pins([{ key: "c", query: "City Palace", place: "City Palace" }], { "City Palace": [hit("City Palace", "tourism:attraction", "Jaipur, Rajasthan, India", at(26.92, 75.82))] }, PUNE.coords);
    expect(out.c).toBeNull();
  });
});

describe("names and towns", () => {
  it("simplerName keeps the place", () => {
    expect(simplerName("Kashi Vishwanath Darshan (Gate 4)")).toBe("Kashi Vishwanath");
    expect(simplerName("Wardha area — tea")).toBe("Wardha");
  });

  it("the towns of a day, from its title and its stay", () => {
    expect(townsOf({ title: "Nagpur → Chandrapur → Asifabad", stay: "Asifabad" })).toEqual(["Nagpur", "Chandrapur", "Asifabad"]);
    expect(townsOf({ title: "Day 3", stay: "" })).toEqual([]);
  });
});

describe("a search that could not be made", () => {
  it("says so, apart from a search that ran and found nothing", async () => {
    search.mockImplementation(async (text: string) => {
      if (text.startsWith("Offline")) throw new Error("network");
      return [];
    });
    const out: Record<string, [LatLng | null, boolean | undefined]> = {};
    await matchPins([q("a", "Offline Fort, Pune"), q("b", "Nowhere Fort, Pune")], PUNE.coords, (key, coords, unsure) => void (out[key] = [coords, unsure]));
    expect(out.a).toEqual([null, true]);
    expect(out.b).toEqual([null, false]);
  });

  it("after two in a row the rest waits for another try", async () => {
    search.mockRejectedValue(new Error("busy"));
    const out: Record<string, boolean | undefined> = {};
    await matchPins(["a", "b", "c", "d"].map((k) => q(k, `${k.toUpperCase()}llora Caves, Aurangabad`)), null, (key, _c, unsure) => void (out[key] = unsure));
    expect(out).toEqual({ a: true, b: true, c: true, d: true });
    expect(search).toHaveBeenCalledTimes(2);
  });
});

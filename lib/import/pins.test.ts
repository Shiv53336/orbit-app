import { afterEach, describe, expect, it, vi } from "vitest";
import type { LatLng } from "../types";

const search = vi.fn();
vi.mock("../geo", async (orig) => ({ ...(await orig<typeof import("../geo")>()), searchPlaces: (...a: unknown[]) => search(...a) }));

import { matchPins, onRoute, type PinQuery } from "./pins";

const PUNE = { lat: 18.5793, lng: 73.9089 };
const DUBAI_AIRPORT = { lat: 25.2532, lng: 55.3657 };
const BURJ = { lat: 25.1972, lng: 55.2744 };
const MARINA = { lat: 25.0805, lng: 55.1403 };
const KERALA = { lat: 10.85, lng: 76.27 };
const hit = (coords: LatLng) => ({ name: "x", coords });

/** Answers each search from a table of query → hits, and runs the stops one at a time so the order is the plan's */
async function pins(queries: PinQuery[], table: Record<string, LatLng[]>, start: LatLng | null = null) {
  search.mockImplementation(async (text: string) => (table[text] ?? []).map(hit));
  const out: Record<string, LatLng | null> = {};
  await matchPins(queries, start, (key, coords) => void (out[key] = coords), undefined, 1);
  return out;
}
const q = (key: string, query: string, place = key): PinQuery => ({ key, query, place });

afterEach(() => search.mockReset());

describe("pins for an imported plan", () => {
  it("a long hop is followed: after the flight every stop still gets its pin", async () => {
    const out = await pins(
      [q("cab", "Pune Airport, Pune, Maharashtra"), q("land", "Dubai International Airport, Dubai"), q("burj", "Burj Khalifa, Dubai"), q("marina", "Dubai Marina, Dubai")],
      { "Pune Airport, Pune, Maharashtra": [PUNE], "Dubai International Airport, Dubai": [DUBAI_AIRPORT], "Burj Khalifa, Dubai": [BURJ], "Dubai Marina, Dubai": [MARINA] },
    );
    expect(out).toEqual({ cab: PUNE, land: DUBAI_AIRPORT, burj: BURJ, marina: MARINA });
  });

  it("near the route still beats far: the namesake in another state loses", async () => {
    const HYD = { lat: 17.385, lng: 78.4867 };
    const MANNANUR = { lat: 16.25, lng: 78.95 };
    const out = await pins([q("hyd", "Hyderabad, Telangana"), q("m", "Mannanur, Telangana")], { "Hyderabad, Telangana": [HYD], "Mannanur, Telangana": [KERALA, MANNANUR] });
    expect(out.m).toEqual(MANNANUR);
  });

  it("a bare name far away is not a hop: it stays without a pin", async () => {
    const out = await pins([q("pune", "Pune Airport, Pune, Maharashtra"), { key: "lunch", query: "Lunch", place: "Lunch" }], { "Pune Airport, Pune, Maharashtra": [PUNE], Lunch: [KERALA] });
    expect(out.lunch).toBeNull();
  });

  it("one wrong far match doesn't pull the next stops away from the route", async () => {
    const SHANIWAR = { lat: 18.5195, lng: 73.8553 };
    const out = await pins(
      [q("pune", "Pune Airport, Pune, Maharashtra"), q("odd", "City Palace, Somewhere"), q("wada", "Shaniwar Wada, Pune")],
      // "Shaniwar Wada, Pune" has a namesake near the stray hit too; the one by the real route is taken
      { "Pune Airport, Pune, Maharashtra": [PUNE], "City Palace, Somewhere": [DUBAI_AIRPORT], "Shaniwar Wada, Pune": [SHANIWAR] },
    );
    expect(out.wada).toEqual(SHANIWAR);
  });

  it("the way home matches the first part of the route again", async () => {
    const out = await pins(
      [q("pune", "Pune Airport, Pune, Maharashtra"), q("dxb", "Dubai International Airport, Dubai"), q("home", "Pune Airport arrivals, Pune")],
      { "Pune Airport, Pune, Maharashtra": [PUNE], "Dubai International Airport, Dubai": [DUBAI_AIRPORT], "Pune Airport arrivals, Pune": [KERALA, PUNE] },
    );
    expect(out.home).toEqual(PUNE);
  });

  it("onRoute takes the hit nearest the last pin among those within reach of any pin", () => {
    expect(onRoute([hit(KERALA), hit(MARINA), hit(BURJ)], DUBAI_AIRPORT, [PUNE, DUBAI_AIRPORT])?.coords).toEqual(BURJ);
    expect(onRoute([hit({ lat: 51.5, lng: -0.12 })], DUBAI_AIRPORT, [PUNE, DUBAI_AIRPORT])).toBeUndefined();
  });
});

describe("a search that could not be made", () => {
  it("says so, apart from a search that ran and found nothing", async () => {
    search.mockImplementation(async (text: string) => {
      if (text.startsWith("Offline")) throw new Error("network");
      return [];
    });
    const out: Record<string, [LatLng | null, boolean | undefined]> = {};
    await matchPins([q("a", "Offline Fort, Pune"), q("b", "Nowhere Fort, Pune")], PUNE, (key, coords, unsure) => void (out[key] = [coords, unsure]), undefined, 1);
    expect(out.a).toEqual([null, true]);
    expect(out.b).toEqual([null, false]);
  });
});

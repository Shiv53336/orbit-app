import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedPlaces, placeHits, searchPlaces, haversineKm, nearFirst } from "./geo";

const feature = (name: string, osm_key: string, osm_value: string, extra: Record<string, string> = {}, at: [number, number] = [69, 22]) => ({
  geometry: { coordinates: at },
  properties: { name, osm_key, osm_value, state: "Gujarat", country: "India", ...extra },
});

// What Photon answers for "Dwarka": a suburb of Nashik first, then the town
const dwarka = {
  features: [
    feature("Dwarka", "place", "suburb", { city: "Nashik", state: "Maharashtra" }, [73.8, 20]),
    feature("Dwarka", "place", "village", { county: "Rampara" }),
    feature("Dwarka", "place", "town", { county: "Okhamandal Taluka" }),
    feature("Dwarka", "place", "town", { county: "Okhamandal Taluka" }),
    feature("Dwarkadhish Temple", "amenity", "place_of_worship", { city: "Dwarka" }),
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("place search", () => {
  it("puts the town first for a trip's places and drops duplicates", () => {
    const hits = placeHits(dwarka, true);
    expect(hits.map((h) => `${h.kind} ${h.detail}`)).toEqual([
      "place:town Okhamandal Taluka, Gujarat, India",
      "place:village Rampara, Gujarat, India",
      "place:suburb Nashik, Maharashtra, India",
      "amenity:place_of_worship Dwarka, Gujarat, India",
    ]);
    // Stops keep Photon's order (the temple can be what you want)
    expect(placeHits(dwarka, false)[0].kind).toBe("place:suburb");
  });

  it("answers a repeated search from memory, without the network", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => dwarka }));
    vi.stubGlobal("fetch", fetchMock);
    expect(cachedPlaces("Dwarka ", null, { towns: true })).toBeUndefined();
    const first = await searchPlaces("Dwarka", null, undefined, { towns: true });
    const again = await searchPlaces("dwarka", null, undefined, { towns: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(again).toBe(first);
    expect(cachedPlaces("DWARKA", null, { towns: true })).toBe(first);
  });
});

describe("results on a day of a trip", () => {
  const ajmer = { lat: 26.45, lng: 74.64 };
  const hit = (label: string, lat: number, lng: number) => ({ label, coords: { lat, lng } });
  it("puts what is near first, the nearest on top, and keeps far places apart", () => {
    const hits = [hit("Hospital", -0.8, 11.6), hit("City Hospital", 26.9, 75.8), hit("Hospital", 48.4, 35), hit("Hospital", 26.46, 74.63)];
    const { near, far } = nearFirst([...hits, hit("City Hospital", 26.9, 75.8)], (at) => haversineKm(at, ajmer));
    expect(near.map((x) => [x.hit.label, Math.round(x.km)])).toEqual([["Hospital", 1], ["City Hospital", expect.any(Number)]]);
    // Another city stays findable, in the order of the search
    expect(far.map((x) => x.hit.coords.lat)).toEqual([-0.8, 48.4]);
  });
});

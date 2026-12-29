import { describe, expect, it } from "vitest";
import { nearList, placesNearby } from "./nearPlaces";

const at = (name: string) => nearList().find((p) => p.name === name)!;
const near = (...names: string[]) => placesNearby(names.map(at)).map((p) => p.name);

describe("places near a route", () => {
  it("knows where every place of its list is, and lists each one once", async () => {
    const src = (await import("node:fs")).readFileSync("lib/nearPlaces.ts", "utf8");
    const written = src.slice(src.indexOf("const BY_COUNTRY"), src.indexOf("/** Letters the list")).match(/"[^"]*"(?=,\n)/g)!.flatMap((l) => l.slice(1, -1).split(", "));
    expect(nearList().map((p) => p.name).length).toBe(written.length);
    expect(new Set(nearList().map((p) => p.name)).size).toBe(written.length);
  });
  it("offers what is close, in the same country", () => {
    expect(near("Kyoto")).toEqual(["Uji", "Nara", "Osaka", "Koyasan"]);
    for (const p of placesNearby([at("Amritsar")])) expect(p.country).toBe("India");
  });
  it("crosses a border only where nobody is checked", () => {
    expect(near("Vienna")).toContain("Bratislava");
    expect(near("Dubrovnik")).not.toContain("Kotor");
  });
  it("leaves out what is on the route, and starts from its last place", () => {
    expect(near("Kyoto", "Nara", "Osaka")).not.toContain("Nara");
    expect(near("Jaipur", "Varanasi")[0]).toBe("Prayagraj");
  });
  it("says nothing where it knows nothing, or there is no pin", () => {
    expect(placesNearby([{ name: "Nuuk", coords: { lat: 64.18, lng: -51.7 } }])).toEqual([]);
    expect(placesNearby([{ name: "Kyoto", coords: null }])).toEqual([]);
  });
});

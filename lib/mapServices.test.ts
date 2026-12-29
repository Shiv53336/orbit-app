import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { mapServices } from "./mapServices";
import { OVERPASS_URL } from "./nearby";
import { DEFAULT_ROUTER } from "./roads";

it("names the router the app was built with, and says walks go to it only when it can route them", () => {
  expect(DEFAULT_ROUTER.kind).toBe("osrm");
  expect(mapServices("osrm")[1]).toBe("The OSRM route service for the routes between your stops. It gets the map positions of the stops, not your name or account.");
  expect(mapServices("valhalla")[1]).toMatch(/^Orbit's own route server .*drives and walks/);
  expect(mapServices("ors")[1]).toMatch(/^OpenRouteService/);
});

it("names the open-map places service and the owners' map server, with what each one gets", () => {
  const all = mapServices("osrm").join("\n");
  expect(OVERPASS_URL).toMatch(/overpass/);
  expect(all).toMatch(/Overpass \(OpenStreetMap\).*that stop's map position/);
  expect(all).toMatch(/own map server.*area around the trip's stops.*IP address/);
});

it("names the map and the place search the app was built with", () => {
  expect(mapServices("osrm")[0]).toMatch(/^OpenFreeMap .*Photon \(komoot\)/);
  expect(mapServices("osrm", { map: "https://tiles.example.com/x", places: "https://places.example.com/api/" })[0]).toMatch(/^Orbit's own map service .*Orbit's own place search/);
});

it("is what the privacy page shows", () => {
  const page = readFileSync("app/privacy/page.tsx", "utf8");
  expect(page).toContain("mapServices()");
  expect(page).not.toMatch(/OSRM/);
});

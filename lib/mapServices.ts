import { DEFAULT_MAP_URL, MAP_URL } from "./mapStyle";
import { DEFAULT_PLACES_URL, PLACES_URL } from "./placeServer";
import { ROUTER, type RouterKind } from "./roads";

/**
 * Who answers the app's map questions, in the privacy page's words. The map, search and router lines follow
 * the settings the app was built with, so changing a server can't leave the page naming the wrong one.
 */
const ROUTE_SERVICE: Record<RouterKind, string> = {
  osrm: "The OSRM route service",
  valhalla: "Orbit's own route server",
  ors: "OpenRouteService (HeiGIT)",
};

export function mapServices(router: RouterKind = ROUTER.kind, { map = MAP_URL, places = PLACES_URL } = {}): string[] {
  const onFoot = router !== "osrm";
  return [
    `${map === DEFAULT_MAP_URL ? "OpenFreeMap" : "Orbit's own map service"} for the online map, and ${places === DEFAULT_PLACES_URL ? "Photon (komoot)" : "Orbit's own place search"} for finding places. They get the part of the map on your screen, the words you search for, and the names and towns of stops Orbit finds a pin for. Not your name or account.`,
    `${ROUTE_SERVICE[router]} for the routes between your stops${onFoot ? ", drives and walks" : ""}. It gets the map positions of the stops, not your name or account.`,
    "Overpass (OpenStreetMap) for places near a stop, when you open Near this stop. It gets that stop's map position, not your name or account.",
    "Orbit's own map server, when you save a trip's map to use without signal. It gets the area around the trip's stops and, like any server, your phone's IP address. No name, no account and not where you are.",
  ];
}

import { ROUTER, type RouterKind } from "./roads";

/**
 * Who answers the app's map questions, in the privacy page's words. The router line follows the setting the
 * app was built with (lib/roads.ts), so changing the server can't leave the page naming the wrong one.
 */
const ROUTE_SERVICE: Record<RouterKind, string> = {
  osrm: "The OSRM route service",
  valhalla: "Orbit's own route server",
  ors: "OpenRouteService (HeiGIT)",
};

export function mapServices(router: RouterKind = ROUTER.kind): string[] {
  const onFoot = router !== "osrm";
  return [
    "OpenFreeMap for the online map, and Photon (komoot) for place search.",
    `${ROUTE_SERVICE[router]} for the routes between your stops${onFoot ? ", drives and walks" : ""}. It gets the map positions of the stops, not your name or account.`,
    "Overpass (OpenStreetMap) for places near a stop, when you open Near this stop. It gets that stop's map position, not your name or account.",
    "Orbit's own map server, when you save a trip's map to use without signal. It gets the area around the trip's stops and, like any server, your phone's IP address. No name, no account and not where you are.",
  ];
}

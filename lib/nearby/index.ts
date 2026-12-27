/**
 * Near this stop. How to use it:
 *
 *   const stop = ...;                                             // needs stop.coords
 *   const kept = cachedNearby(trip.id, stop.id, stop.coords);     // shows at once, offline too
 *   const fresh = await fetchNearby(stop.coords);                 // one Overpass look-up; throws NearbyError
 *   saveNearby(trip.id, stop.id, fresh);
 *   ofKind(fresh.places, "toilets")                               // nearest first; .metres, .facts, .hours
 *   walkText(place.metres)                                        // "about 5 min"
 *   hoursLine(place.hours, weekday)                               // "Tue 9 am to 6 pm" or "Hours unknown"
 *
 *   withOwnPlace(days, stop.id, "toilets", "Clean toilets at the east gate, free", user.id, Date.now())
 *   nearbyMessage(stop.place, "toilets", stop.near ?? [], fresh.places)   // text for an update
 *   cachedNearbyForTrip(trip.id, trip.days)                       // everything kept, for the trip pack
 *   restoreNearby(trip.id, pack)                                  // and back onto a phone
 *
 * components/trip/NearbySheet.tsx is the screen. The server address is one setting
 * (NEXT_PUBLIC_OVERPASS_URL); docs/NEARBY.md has the limits.
 */
export * from "./types";
export { KINDS, WALK_RADIUS_M, WIDE_RADIUS_M, factsOf, kindOf, type KindInfo } from "./kinds";
export { clock, hoursLine, hoursOn, hoursText, parseHours, type Hours } from "./hours";
export { GROUP_M_PER_MIN, WALK_FACTOR, WALK_SHOWN_UP_TO_MIN, walkMinutes, walkText } from "./walk";
export { KEEP_PER_KIND, MAX_ELEMENTS, MIN_GAP_MS, NearbyError, OVERPASS_URL, QUERY_TIMEOUT_S, countByKind, fetchNearby, metresApart, nearbyQuery, ofKind, placesFromOverpass } from "./overpass";
export { MOVED_M, STALE_MS, cachedNearby, cachedNearbyForTrip, forgetNearby, isStale, restoreNearby, saveNearby } from "./cache";
export { MESSAGE_MAX, OWN_PER_STOP_MAX, OWN_TEXT_MAX, nearbyMessage, withOwnPlace, withoutOwnPlace } from "./own";

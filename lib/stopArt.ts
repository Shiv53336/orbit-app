import {
  kindFile,
  sceneFile,
  sightScene,
  stopKind,
  type Scene,
  type StopKind,
  type StopInput,
} from "./silhouette";
import type { LatLng, Stop, Trip } from "./types";

type Drawn = Pick<Stop, "place"> &
  Partial<Pick<Stop, "placeEn" | "coords" | "leg" | "chips">>;

/** What the import calls a stop that is a way of travelling (lib/import/apply.ts), and its drawing */
const RIDES: [RegExp, StopKind][] = [
  [/^(?:✈️\s*)?flight$/iu, "flight"],
  [/^(?:🚆\s*)?train$/iu, "train"],
  [/^(?:🚌\s*)?bus$/iu, "bus"],
  [/^(?:🚗|🚕)?\s*(?:car|cab)$/iu, "car"],
  [/^(?:🚤\s*)?boat$/iu, "ship"],
];
/** A name that says the group is on its way: "Leave Hyderabad", "To Madurai", "IndiGo 6E-412 Pune → Varanasi". A temple with a "Car" tag is a temple. */
const ON_THE_WAY =
  /^(?:(?:after|post) \p{L}+,? )?(?:leave|leaving|depart\w*|drive|driving|set off|head|start|to|fly|flight|train|bus|cab|taxi|car|ferry|boat|cruise|transfer|pick-?up|drop)\b|→|->|\b(?:flight|express|ferry|boat ride|transfer|airways|airlines|indigo|volvo)\b|\b[A-Z0-9]{2}-?\d{3,4}\b/iu;
const rideOf = (stop: Drawn): StopKind | null => {
  if (!stop.chips?.length || !ON_THE_WAY.test(stop.placeEn || stop.place)) return null;
  for (const c of stop.chips) {
    const hit = RIDES.find(([re]) => re.test(c.text.trim()));
    if (hit) return hit[1];
  }
  return null;
};

/** The map with a pin: a stop of the group's own that no drawing fits */
export const OWN_PIC = kindFile("own-stop");

/**
 * Where a trip is, for a stop that has no pin yet: a dinner in Japan is not served on an Indian plate. Null on a trip
 * to several places, where it could be any of them.
 */
export function aroundOf(
  trip: Pick<Trip, "days" | "destinations">,
): LatLng | null {
  const list = trip.destinations ?? [];
  if (list.length > 1) return null;
  return (
    list[0]?.coords ??
    trip.days.flatMap((d) => d.stops).find((s) => s.coords)?.coords ??
    null
  );
}

/** A sight's or a search result's small picture; `about` is the line under its name */
export const placeArt = (place: StopInput): string => kindFile(stopKind(place));

/** A stop's small picture, from its English name; null when no drawing fits (then OWN_PIC stands for it) */
export function stopArt(stop: Drawn, around?: LatLng | null): string | null {
  // A flight, train or boat the import knew for what it is
  if (stop.leg)
    return kindFile(stop.leg.mode === "boat" ? "ship" : stop.leg.mode);
  const ride = rideOf(stop);
  if (ride) return kindFile(ride);
  const kind = stopKind({
    name: stop.placeEn || stop.place,
    coords: stop.coords,
    around,
  });
  return kind === "own-stop" ? null : kindFile(kind);
}

/** A sight on a card: what it is (its own temple, fort or ghat), else the scene of the place it is in */
export function sightCard(sight: StopInput, place?: Scene): string {
  const kind = stopKind(sight);
  return kind === "own-stop"
    ? sceneFile(sightScene(sight, place))
    : kindFile(kind);
}

/** The big scene for one sight, for a header too wide for the small pictures */
export const sightArt = (sight: StopInput, place?: Scene): string =>
  sceneFile(sightScene(sight, place));

/** The picture of a booking, the same in Manage, To-do and Notifications: a boat for "Boat for 40, sunrise". */
export function bookingArt(booking: { title: string; category?: string; stopId?: string | null }, trip: Pick<Trip, "days" | "destinations">): string | null {
  const stop = booking.stopId ? trip.days.flatMap((d) => d.stops).find((s) => s.id === booking.stopId) : null;
  return filedArt(booking, stop, aroundOf(trip));
}

/**
 * The picture beside a booking or an expense: the stop it is for, else what its own name or the kind it was filed as
 * says. Null when neither does: the row keeps the sign of its kind.
 */
export function filedArt(
  filed: { title: string; category?: string },
  stop: Drawn | null | undefined,
  around?: LatLng | null,
): string | null {
  const place = stop && stopArt(stop, around);
  if (place) return place;
  const kind = stopKind({
    name: filed.title,
    category: filed.category,
    around: stop?.coords ?? around,
  });
  return kind === "own-stop" ? null : kindFile(kind);
}

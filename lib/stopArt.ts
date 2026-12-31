import {
  kindFile,
  knownPin,
  sceneFile,
  sightScene,
  stopKind,
  type Scene,
  type StopKind,
  type StopInput,
} from "./silhouette";
import type { LatLng, Stop, Trip } from "./types";

type Drawn = Pick<Stop, "place"> &
  Partial<Pick<Stop, "note" | "noteEn" | "placeEn" | "coords" | "leg" | "chips">>;

/** What the import calls a stop that is a way of travelling (lib/import/apply.ts), and its drawing */
const RIDES: [RegExp, StopKind][] = [
  [/^(?:✈️\s*)?flight$/iu, "flight"],
  [/^(?:🚆\s*)?train$/iu, "train"],
  [/^(?:🚌\s*)?bus$/iu, "bus"],
  [/^(?:🚗\s*)?car$/iu, "road"],
  [/^(?:🚕\s*)?(?:cab|taxi)$/iu, "car"],
  [/^(?:🚤\s*)?boat$/iu, "ship"],
];
/** A name that says the group is on its way: "Leave Nagpur", "To Nashik", "IndiGo 6E-412 Pune → Varanasi". A temple with a "Car" tag is a temple. */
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

/** "Hindu temple in Varanasi, India": what an article says about a place, not what the group does there */
const ABOUT =
  /^(?:[\p{L}\p{N}'’-]+ ){1,6}(?:in|at|on|of|near) (?:the )?\p{Lu}.{0,80}$/u;

/** The map with a pin: a stop of the group's own that no drawing fits */
export const OWN_PIC = kindFile("own-stop");

/**
 * Where a stop is, roughly, while it has no pin: a dinner in Japan is not served on an Indian plate. `where` is the
 * stop's id or the number of its day. On a trip to several places it is the one the group is in that day, so without
 * `where` nothing can be said (null).
 */
export function aroundOf(
  trip: Pick<Trip, "days" | "destinations">,
  where?: string | number,
): LatLng | null {
  const list = trip.destinations ?? [];
  const day =
    typeof where === "string"
      ? trip.days.findIndex((d) => d.stops.some((s) => s.id === where)) + 1
      : (where ?? 0);
  const pinOn = (n: number) =>
    trip.days[n - 1]?.stops.find((s) => s.coords)?.coords ?? null;
  const at = (d: (typeof list)[number] | undefined) =>
    d ? (d.coords ?? knownPin(d.name)) : null;
  if (list.length > 1) {
    if (!day) return null;
    return (
      pinOn(day) ??
      at(list.find((d) => day >= d.fromDay && day <= d.toDay)) ??
      null
    );
  }
  return (
    at(list[0]) ??
    pinOn(day) ??
    trip.days.flatMap((d) => d.stops).find((s) => s.coords)?.coords ??
    null
  );
}

/** Food on a trip, before anyone says what was eaten: an Indian plate only when the whole trip is where people eat from one */
export function mealArt(trip: Pick<Trip, "days" | "destinations">): string {
  const list = trip.destinations ?? [];
  const pins = list.length > 1 ? list.map((d) => d.coords ?? knownPin(d.name)) : [aroundOf(trip)];
  return kindFile(pins.every((around) => stopKind({ name: "Food", around }) === "thali") ? "thali" : "food");
}

/** A sight's or a search result's small picture; `about` is the line under its name */
export const placeArt = (place: StopInput): string => kindFile(stopKind(place));

/** A stop's small picture, from its English name (and the line about it when the name says nothing); null when no drawing fits (then OWN_PIC stands for it) */
export function stopArt(stop: Drawn, around?: LatLng | null): string | null {
  // A flight, train or boat the import knew for what it is
  if (stop.leg)
    return kindFile(stop.leg.mode === "boat" ? "ship" : stop.leg.mode);
  const ride = rideOf(stop);
  if (ride) return kindFile(ride);
  const what = {
    name: stop.placeEn || stop.place,
    coords: stop.coords,
    around,
  };
  const line = (stop.noteEn || stop.note || "").trim();
  let kind = stopKind(what);
  // A sight that was picked keeps its line as the note: it says what the name doesn't
  if (kind === "own-stop" && ABOUT.test(line))
    kind = stopKind({ ...what, about: line });
  return kind === "own-stop" ? null : kindFile(kind);
}

/** A sight on a card: what it is (its own temple, fort or ghat), else the scene of the place it is in */
export function sightCard(sight: StopInput, place?: Scene): string {
  const kind = stopKind(sight);
  return kind === "own-stop"
    ? sceneFile(sightScene(sight, place))
    : kindFile(kind);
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

import { placeScene, type Scene } from "./silhouette";
import type { BadgeIcon, Trip } from "./types";

/** The drawing each icon picks. The compass (which every trip starts with) and the camera have none: the place shows instead. */
const BY_ICON: Partial<Record<BadgeIcon, Scene>> = { temple: "temple", mountain: "hills", tent: "forest", waves: "coast", car: "road", plane: "city" };

/** The drawings offered as a cover besides the place itself, each with the icon that stands for it */
export const DRAWN_COVERS: { icon: BadgeIcon; label: string }[] = [
  { icon: "waves", label: "Coast" },
  { icon: "mountain", label: "Mountains" },
  { icon: "temple", label: "Temple" },
  { icon: "plane", label: "City" },
  { icon: "car", label: "Road trip" },
  { icon: "tent", label: "Forest" },
];

/** The drawing somebody chose by its icon, or null while the trip shows its place */
export const chosenScene = (badge: Trip["badge"]): Scene | null => (badge?.kind === "icon" && BY_ICON[badge.icon]) || null;

/**
 * The scene a trip shows: the drawing chosen for it, else the one of the place it goes to (on `day`, for a trip to
 * several places). A trip without a place is known by its name, the titles of its days and its first pin.
 */
export function sceneFor(trip: Pick<Trip, "name" | "days" | "badge" | "destinations">, day?: number): Scene {
  const chosen = chosenScene(trip.badge);
  if (chosen) return chosen;
  const days = trip.days ?? [];
  const list = trip.destinations ?? [];
  const dest = list.find((d) => day && day >= d.fromDay && day <= d.toDay) ?? list[0];
  const titles = (of: typeof days) => of.map((d) => d.titleEn || d.title || "").filter(Boolean);
  if (dest) return placeScene({ name: dest.name, coords: dest.coords, days: [trip.name, ...titles(list.length > 1 ? days.slice(dest.fromDay - 1, dest.toDay) : days)] });
  return placeScene({ name: trip.name, days: titles(days), coords: days.flatMap((d) => d.stops ?? []).find((s) => s.coords)?.coords });
}

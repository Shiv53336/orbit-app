import { hasDates, sortTripsByPhase, tripPhase } from "./dates";
import type { Trip } from "./types";

type StatTrip = Pick<Trip, "id" | "name" | "startDate" | "days" | "destinations">;

export interface ProfileStats {
  /** Days on trips so far: whole trips that are over, and the days of one that is on */
  daysAway: number;
  /** Different places those trips went to; a trip that names none counts as one */
  places: number;
  /** "Now", "Tomorrow", "In 25 days", "No dates yet" or "Nothing yet" */
  next: string;
}

export function profileStats(trips: StatTrip[], now: Date): ProfileStats {
  let daysAway = 0;
  const places = new Set<string>();
  let next = "Nothing yet";
  for (const t of sortTripsByPhase(trips, now)) {
    const p = tripPhase(t, now);
    if (p.phase === "upcoming") {
      if (next === "Nothing yet" || (next === "No dates yet" && hasDates(t))) next = !hasDates(t) ? "No dates yet" : p.inDays === 1 ? "Tomorrow" : `In ${p.inDays} days`;
      continue;
    }
    const day = p.phase === "live" ? p.day : t.days.length;
    daysAway += day;
    if (p.phase === "live") next = "Now";
    // A place a live trip hasn't reached yet doesn't count
    const been = (t.destinations ?? []).filter((d) => d.name.trim() && d.fromDay <= day);
    if (been.length) for (const d of been) places.add(d.name.trim().toLowerCase());
    else places.add(`trip:${t.id}`);
  }
  return { daysAway, places: places.size, next };
}

/** "Hampi, Varanasi and Goa", or "Hampi, Varanasi and 4 more" */
export function namesOf(names: string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= max) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, max - 1).join(", ")} and ${names.length - max + 1} more`;
}

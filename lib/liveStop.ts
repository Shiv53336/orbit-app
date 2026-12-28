import { tripMinutes } from "./tripClock";
import { sortStops, stopStatuses, tripPhase } from "./dates";
import type { Stop, Trip } from "./types";

export interface LiveStop {
  /** The stop to act on: where the group is, else the next one. Null when nothing is left today. */
  stop: Stop | null;
  /** True when its time has come */
  here: boolean;
  /** Stops planned today; 0 is a free day rather than a finished one */
  count: number;
  nowMin: number;
  /** The first stop of the next day, for "Tomorrow, 7:00 AM: …" */
  tomorrow: Stop | null;
}

/** What a live trip is doing now. Home and the Plan both read it, so they always name the same stop. */
export function liveStop(trip: Pick<Trip, "startDate" | "days">, now: Date): LiveStop | null {
  const phase = tripPhase(trip as Trip, now);
  if (phase.phase !== "live") return null;
  const day = trip.days[phase.day - 1];
  const stops = sortStops(day?.stops ?? []);
  const statuses = day ? stopStatuses(trip, phase.day, { ...day, stops }, now) : [];
  const at = statuses.indexOf("now");
  const here = at >= 0 && !stops[at].done;
  const stop = here ? stops[at] : (stops.find((s, i) => !s.done && statuses[i] === "upcoming") ?? null);
  return {
    stop,
    here,
    count: stops.length,
    nowMin: tripMinutes(trip, now),
    tomorrow: sortStops(trip.days[phase.day]?.stops ?? [])[0] ?? null,
  };
}


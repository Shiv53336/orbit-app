import { isSettingOff } from "./planWords";
import { tripMinutes, untilOf } from "./tripClock";
import { sortStops, stopStatuses, tripPhase } from "./dates";
import { closingMin } from "./dayTimes";
import type { Stop, Trip } from "./types";
import { going } from "./skipped";

export interface LiveStop {
  /** The stop to act on: where the group is, else the next one. Null when nothing is left today. */
  stop: Stop | null;
  /** True when its time has come */
  here: boolean;
  /** An earlier stop nobody ticked, offered once the day's last one is done */
  earlier: boolean;
  /** Stops planned today; 0 is a free day rather than a finished one */
  count: number;
  nowMin: number;
  /** Minutes until the stop's time, 0 once it has come. On a day with a flight the two clocks are counted in. */
  wait: number;
  /** The first stop of the next day, for "Tomorrow, 7:00 AM: …" */
  tomorrow: Stop | null;
}

/** Once "Leave Hyderabad" is this many minutes ago the group is on the road, and the next stop is what counts */
const LEFT_AFTER = 15;

/**
 * What a live trip is doing now. Home and the Plan both read it, so they always name the same stop.
 * `canEdit`: true for someone who can tick stops: after the last one, those still open come up again. False for
 * someone who can't: a place that has closed is behind them, though nobody ticked it. Left out: neither.
 */
export function liveStop(trip: Pick<Trip, "startDate" | "days">, now: Date, canEdit?: boolean): LiveStop | null {
  const phase = tripPhase(trip as Trip, now);
  if (phase.phase !== "live") return null;
  const day = trip.days[phase.day - 1];
  const stops = sortStops(going(day?.stops ?? []));
  const statuses = day ? stopStatuses(trip, phase.day, { ...day, stops }, now) : [];
  const at = statuses.indexOf("now");
  const nowMin = tripMinutes(trip, now);
  const shut = canEdit === false && at >= 0 && (closingMin(stops[at]) ?? Infinity) <= nowMin;
  const until = untilOf(stops, nowMin, now.getTime());
  const gone = at >= 0 && isSettingOff(stops[at]) && until(stops[at]) <= -LEFT_AFTER && stops.some((s, i) => i > at && !s.done);
  const here = at >= 0 && !stops[at].done && !shut && !gone;
  const next = here ? stops[at] : stops.find((s, i) => !s.done && statuses[i] === "upcoming");
  const open = !next && canEdit ? stops.find((s) => !s.done) : undefined;
  const stop = next ?? open ?? null;
  return {
    stop,
    here,
    earlier: !!open,
    count: stops.length,
    nowMin,
    wait: stop ? Math.max(0, until(stop)) : 0,
    tomorrow: sortStops(going(trip.days[phase.day]?.stops ?? []))[0] ?? null,
  };
}


import { legBetween } from "../geo";
import { withTimes } from "../reorder";
import { ROUTER, type Router } from "../roads";
import type { Day, LatLng, Stop } from "../types";
import { sortStops } from "../dates";
import { canRoute, matrixFor, type EngineOptions } from "./engine";
import { checkDay, dayInput, MAX_MOVABLE, type DayInput, type DayTiming } from "./timing";
import { going } from "../skipped";

/**
 * The timing check as the plan and the map show it. An alarm never rests on a guess: a leg whose time is
 * only worked out from the straight line (no road or path route yet, a flight, a train) counts as not
 * known, so it can make nobody late. A trek's hours come from the walking rule over the real path; those
 * count, and are worded with "About".
 */

type NameOf = (s: Stop) => string;

export function fitInput(dayStops: Stop[], nameOf?: NameOf): DayInput {
  const input = dayInput(dayStops, nameOf);
  const sorted = sortStops(going(dayStops));
  const legs = input.legs.map((leg, i) => {
    const own = legBetween(sorted[i], sorted[i + 1]);
    // The organiser's own time stands, also where the distance looks wrong for the plan
    if (own?.timeTyped) return { ...leg, minutes: own.minutes, estimate: false };
    if (leg.estimate) return { ...leg, minutes: null };
    return own?.rule ? { ...leg, estimate: true } : leg;
  });
  return { ...input, legs };
}

/** Does the day fit, from what is known. No network and no suggested order: quick enough for every day of the plan. */
export function dayFit(dayStops: Stop[], nameOf?: NameOf): DayTiming {
  const input = fitInput(dayStops, nameOf);
  return checkDay(input.stops, input.legs);
}

/** True when there is another order worth asking the route server about. */
export function canReorder(input: DayInput, router: Router = ROUTER): boolean {
  const n = input.stops.length;
  const movable = input.stops.filter((s, i) => !s.fixed && i > 0 && i < n - 1).length;
  return movable >= 2 && movable <= MAX_MOVABLE && !!input.kind && input.points.every(Boolean) && input.legs.every((l) => l.minutes !== null) && canRoute(input.kind, router);
}

/** The same check with a better order when there is one. Asks the route server for one matrix; without an answer there is simply no suggestion. */
export async function fitWithOrder(dayStops: Stop[], opts: EngineOptions & { router?: Router; nameOf?: NameOf } = {}): Promise<DayTiming> {
  const input = fitInput(dayStops, opts.nameOf);
  const router = opts.router ?? ROUTER;
  const plain = checkDay(input.stops, input.legs);
  if (!plain.headline || !canReorder(input, router)) return plain;
  const m = await matrixFor(input.points as LatLng[], input.kind!, router, opts);
  return m.ok ? checkDay(input.stops, input.legs, { matrixSeconds: m.seconds, matrixEstimate: input.kind === "hike" }) : plain;
}

/** The days with the suggested order in place: new times, and nothing else changed. */
export const inNewOrder = (days: Day[], day: number, times: Record<string, string>): Day[] => withTimes(days, day, times);

/**
 * Undo of a new order, onto the days as they are now: each stop that still has the time the order gave it
 * gets its old time back, and the drive typed for it. A time someone has changed since stays.
 */
export function backToOrder(days: Day[], day: number, before: Stop[], times: Record<string, string>): Day[] {
  const old = new Map(before.map((s) => [s.id, s]));
  return days.map((d, i) =>
    i !== day - 1
      ? d
      : {
          ...d,
          stops: d.stops.map((s) => {
            const was = old.get(s.id);
            return was && times[s.id] && s.time === times[s.id] ? { ...s, time: was.time, legOverride: was.legOverride ?? null } : s;
          }),
        },
  );
}

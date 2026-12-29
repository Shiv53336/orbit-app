import { addDays, daysInFront, hasDates, parseISODate, toISODate } from "./dates";
import { newId } from "./ids";
import type { Day, PlanChange, Trip, UserId } from "./types";

/**
 * Who changed what in the plan, kept on the trip itself (Trip.planLog), so the others find it in Notifications.
 * It is made from the difference between the plan before and after a save, in one place (updateTrip of both
 * repositories): no screen has to remember to write it. Ticks, pins, road times and notes are not news.
 */

/** Kept on the trip: the newest of these, and none older than a week */
export const PLAN_LOG_MAX = 40;
export const PLAN_LOG_MS = 7 * 86_400_000;
/** A save that touches more stops than this (an import, a new order for the day) is one line: "changed the plan" */
const EACH = 8;

type What = Pick<PlanChange, "what" | "stop" | "place" | "day" | "time">;

/** The stops that came, went, moved to another day, or got another time or name. `front`: days added before the plan, which move no stop off its date. */
export function planChanges(before: Day[], after: Day[], front = 0): What[] {
  const at = (days: Day[]) => new Map(days.flatMap((d, i) => d.stops.map((s) => [s.id, { s, day: i + 1 }] as const)));
  const was = new Map([...at(before)].map(([id, w]) => [id, { ...w, day: w.day + front }] as const));
  const now = at(after);
  const out: What[] = [];
  for (const [id, { s, day }] of now) {
    const w = was.get(id);
    if (!w) out.push({ what: "added", stop: id, place: s.place, day });
    else if (w.day !== day) out.push({ what: "moved", stop: id, place: s.place, day });
    else if (w.s.time !== s.time) out.push({ what: "time", stop: id, place: s.place, day, ...(s.time ? { time: s.time } : {}) });
    else if (w.s.place !== s.place) out.push({ what: "renamed", stop: id, place: s.place, day });
  }
  for (const [id, { s, day }] of was) if (!now.has(id)) out.push({ what: "removed", stop: id, place: s.place, day });
  return out;
}

/**
 * The trip's log after a save, or undefined when there is nothing to tell anyone. A day moved by "Running late"
 * has its own line (Trip.lastShift), and on a trip with nobody else on it there is nobody to tell.
 */
export function planLogAfter(from: Trip, patch: Partial<Pick<Trip, "days" | "startDate" | "lastShift">>, uid: UserId | null, now = Date.now()): PlanChange[] | undefined {
  if (!uid || from.memberUserIds.length < 2 || (patch.lastShift && patch.lastShift.at !== from.lastShift?.at)) return undefined;
  // A day added at the start gives every stop another number and none another date
  const front = patch.days && patch.startDate ? daysInFront(from, patch.startDate, toISODate(addDays(parseISODate(patch.startDate), patch.days.length - 1))) : 0;
  const list: What[] = patch.days ? planChanges(from.days, patch.days, front) : [];
  if (patch.startDate && patch.startDate !== from.startDate && hasDates({ startDate: patch.startDate })) list.push({ what: "dates", stop: "", place: "", day: 0 });
  if (!list.length) return undefined;
  const days = new Set(list.map((c) => c.day));
  const rows: What[] = list.length > EACH ? [{ what: "many", stop: "", place: String(list.length), day: days.size === 1 ? list[0].day : 0 }] : list;
  return trimLog([...(from.planLog ?? []), ...rows.map((c) => ({ ...c, id: newId(), by: uid, at: now }))], now);
}

export function trimLog(log: PlanChange[], now = Date.now()): PlanChange[] {
  return log
    .filter((c) => now - c.at < PLAN_LOG_MS)
    .sort((a, b) => a.at - b.at)
    .slice(-PLAN_LOG_MAX);
}

/** What is left of one person's changes: a stop that was added and taken away again (or put back) is no news, and of two changes to a stop the last one counts. */
export function netChanges(list: PlanChange[]): PlanChange[] {
  const out = new Map<string, PlanChange>();
  for (const c of [...list].sort((a, b) => a.at - b.at)) {
    const key = c.stop || c.what;
    const w = out.get(key);
    if (c.what === "many") out.set(c.id, c);
    else if (!w) out.set(key, c);
    else if (w.what === "added" && c.what === "removed") out.delete(key);
    else if (w.what === "removed" && c.what === "added") out.delete(key);
    // Still new to the others, wherever it went meanwhile
    else out.set(key, { ...c, what: w.what === "added" ? "added" : c.what });
  }
  return [...out.values()];
}

/** "added Marina Beach to day 3", "changed 4 stops on day 2", or null when nothing is left to tell. Follows a person's name. */
export function planWords(list: PlanChange[], time: (hhmm: string) => string): string | null {
  const net = netChanges(list);
  if (!net.length) return null;
  if (net.length === 1) {
    const c = net[0];
    if (c.what === "added") return `added ${c.place} to day ${c.day}`;
    if (c.what === "removed") return `took ${c.place} off day ${c.day}`;
    if (c.what === "moved") return `moved ${c.place} to day ${c.day}`;
    if (c.what === "renamed") return `changed a stop on day ${c.day} to ${c.place}`;
    if (c.what === "time") return c.time ? `moved ${c.place} to ${time(c.time)}` : `took the time off ${c.place}`;
    if (c.what === "dates") return "changed the trip's dates";
  }
  const n = net.reduce((sum, c) => sum + (c.what === "many" ? Number(c.place) || 1 : c.what === "dates" ? 0 : 1), 0);
  const days = [...new Set(net.filter((c) => c.what !== "dates").map((c) => c.day))];
  const all = net.every((c) => c.what === "added") ? "added" : net.every((c) => c.what === "removed") ? "took" : null;
  const stops = `${n} ${n === 1 ? "stop" : "stops"}`;
  const day = days.length === 1 && days[0] ? days[0] : 0;
  const line = all === "added" ? `added ${stops} to ${day ? `day ${day}` : "the plan"}` : all === "took" ? `took ${stops} off ${day ? `day ${day}` : "the plan"}` : `changed ${stops} ${day ? `on day ${day}` : "in the plan"}`;
  return net.some((c) => c.what === "dates") ? `${line} and the dates` : line;
}

/** Someone here changed a plan that others follow: lib/push.ts tells them, once the changes have stopped for a moment. */
type Told = (tripId: string) => void;
let told: Told = () => undefined;
export const onPlanChanged = (cb: Told) => void (told = cb);
export const planChanged = (tripId: string) => told(tripId);

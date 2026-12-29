/**
 * Clock times within one day. Kept apart from lib/stopTime.ts (which needs the map code) so the Cloud
 * Functions can use it too: lib/cutoff.ts runs on the server for Running late.
 */

export const toMin = (t: string): number => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * When a stop closes, in minutes from the start of its day. A closing time in the small hours on a stop
 * planned for the afternoon or evening is after midnight: dinner at 21:30 at a place open till 01:00 closes
 * 25 hours into the day. Read as 1 am that same morning it was "missed" by 20 hours before anyone sat down.
 */
export function closingMin(stop: { time: string; closesAt?: string | null }): number | null {
  if (!stop.closesAt) return null;
  const closes = toMin(stop.closesAt);
  const at = toMin(stop.time);
  return closes < at && closes < SMALL_HOURS && at >= NOON ? closes + 24 * 60 : closes;
}
const SMALL_HOURS = 6 * 60;
const NOON = 12 * 60;

/** How long Orbit assumes a stop lasts when nothing says otherwise. */
export const DEFAULT_VISIT_MIN = 60;

/** How long the group stays at a stop: the organiser's own length, else about an hour. */
export const visitMin = (stop: { stayMin?: number | null }): number => stop.stayMin || DEFAULT_VISIT_MIN;

/**
 * True when a group that gets to a stop at `at` (minutes of the day) is not done there before it closes. The one rule
 * for closing times: Running late, Add and Edit stop, the reorder and "Leave by" all ask this.
 */
export function closesTooSoon(stop: { time: string; closesAt?: string | null; stayMin?: number | null }, at: number = toMin(stop.time)): boolean {
  const closes = closingMin(stop);
  return closes !== null && at + visitMin(stop) > closes;
}

/** The last moment to get to a stop: in time to be done before it closes, and never earlier than it is planned. */
export function lastArrival(stop: { time: string; closesAt?: string | null; stayMin?: number | null }): number {
  const closes = closingMin(stop);
  return closes === null ? toMin(stop.time) : Math.max(toMin(stop.time), closes - visitMin(stop));
}

/** The last time a stop can have, and how far apart two stops are kept when they have to be squeezed */
const LAST_SLOT = 23 * 60 + 55;
const SQUEEZE = 5;

/** Minutes since midnight as "HH:mm", exactly (hhmm() above also pulls late times back to 23:45). */
export function clock(total: number): string {
  const m = Math.max(0, Math.min(1439, Math.round(total)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Times for one day's stops that still fit the day. A day can't cross midnight, so stops pushed past its end
 * are pulled back to its last minutes, in the same order and five minutes apart: 22:30, 23:00 and 23:30
 * pushed by 90 minutes become 23:45, 23:50 and 23:55. They used to be shown one way and all saved as 23:45,
 * which also lost their order. Times that already fit are not touched.
 */
export function fitDay(minutes: number[]): number[] {
  const out = minutes.map((m) => Math.max(0, Math.round(m)));
  if (!out.some((m) => m > LAST_SLOT)) return out;
  const order = out.map((_, i) => i).sort((a, b) => out[a] - out[b] || a - b);
  let cap = LAST_SLOT;
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    out[i] = Math.max(0, Math.min(out[i], cap));
    cap = out[i] - SQUEEZE;
  }
  return out;
}

/**
 * A day's time slots with no two the same: ties are spread five minutes apart, later ones moving on (or, at
 * the very end of the day, earlier ones moving back). Stops that share one time have no order to change, so
 * reordering them did nothing while saying "New order saved".
 */
export function distinctSlots(slots: string[]): string[] {
  const m = slots.map(toMin);
  for (let i = 1; i < m.length; i++) if (m[i] <= m[i - 1]) m[i] = m[i - 1] + SQUEEZE;
  return fitDay(m).map(clock);
}

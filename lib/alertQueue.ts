import type { NotifyKind } from "./notify";

/**
 * Alerts for the others that still have to be asked of the server. One that is tried with no signal used to be
 * lost: now it is kept on the phone, also when Orbit is closed, and asked for again when there is a connection.
 * Pure: lib/push.ts gives it the storage, the clock and the server.
 */
export interface Alert {
  tripId: string;
  kind: NotifyKind;
  id?: string;
  count?: number;
  /** When it happened */
  at: number;
  /** Not before then: changes to a plan are told once, when they have stopped for a moment */
  due?: number;
}

/** Older than this it is no news (the server's own limit, WAITED_MS in lib/notify.ts) */
export const KEEP_MS = 24 * 3_600_000;
/** From this age on the server is told that it waited, so it doesn't take it for a replay */
const WAITED = 60_000;
const PLAN_QUIET = 90_000;
const PLAN_LATEST = 6 * 60_000;

/** The list with one more. An update, a shift and a plan change are read from the trip itself, so one of each per trip is enough. */
export function addAlert(list: Alert[], a: Omit<Alert, "at" | "due">, now: number): Alert[] {
  const same = (x: Alert) => x.tripId === a.tripId && x.kind === a.kind && x.id === a.id;
  const was = list.find(same);
  // The clock of a plan alert starts again with each change, but not for ever
  const first = a.kind === "plan" && was ? was.at : now;
  return [...list.filter((x) => !same(x)), { ...a, at: first, ...(a.kind === "plan" ? { due: Math.min(now + PLAN_QUIET, first + PLAN_LATEST) } : {}) }];
}

/** Asks the server for each one that is due. Returns what stays on the list, and when to look again (null: when something changes). */
export async function sendAlerts(list: Alert[], now: number, ask: (a: Alert, waited: boolean) => Promise<"done" | "later">): Promise<{ left: Alert[]; next: number | null }> {
  const left: Alert[] = [];
  let next: number | null = null;
  const at = (t: number) => (next = next === null ? t : Math.min(next, t));
  for (const a of list) {
    if (now - a.at > KEEP_MS) continue;
    if (a.due && a.due > now) {
      left.push(a);
      at(a.due);
    } else if ((await ask(a, now - a.at > (a.kind === "plan" ? PLAN_LATEST + WAITED : WAITED))) === "later") {
      left.push(a);
      at(now + 60_000);
    }
  }
  return { left, next };
}

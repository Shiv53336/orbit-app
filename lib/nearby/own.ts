import { newId } from "../ids";
import type { Day } from "../types";
import { hoursLine } from "./hours";
import { KINDS } from "./kinds";
import type { NearbyKind, NearPlace, OwnPlace } from "./types";
import { walkText } from "./walk";
import type { DistanceUnit } from "../units";

/**
 * What the leader knows and the map does not: "Clean toilets at the east gate, free". These are
 * saved on the stop itself (Stop.near), inside the plan, so they sync and merge like any other
 * edit to a stop and reach travellers who are offline later. Plus the short list to send the group.
 */

export const OWN_TEXT_MAX = 120;
export const OWN_PER_STOP_MAX = 20;

const editStop = (days: Day[], stopId: string, change: (near: OwnPlace[]) => OwnPlace[]): Day[] =>
  days.map((d) => {
    if (!d.stops.some((s) => s.id === stopId)) return d;
    return {
      ...d,
      stops: d.stops.map((s) => {
        if (s.id !== stopId) return s;
        const near = change(s.near ?? []);
        if (near.length) return { ...s, near };
        const { near: _gone, ...rest } = s;
        return rest;
      }),
    };
  });

/** The plan with one more of the leader's places on a stop. Empty text, or a stop that is full, changes nothing. */
export function withOwnPlace(days: Day[], stopId: string, kind: NearbyKind, text: string, by: string, at: number, id = newId()): Day[] {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, OWN_TEXT_MAX);
  if (!clean) return days;
  return editStop(days, stopId, (near) => (near.length >= OWN_PER_STOP_MAX ? near : [...near, { id, kind, text: clean, by, at }]));
}

export function withoutOwnPlace(days: Day[], stopId: string, id: string): Day[] {
  return editStop(days, stopId, (near) => near.filter((p) => p.id !== id));
}

/** A fact in the middle of a line: "free", "for customers". A bank's, a brand's or a faith's name stays as it is written. */
const inLine = (kind: NearbyKind, fact: string): string => (kind === "fuel" || (kind === "cash" && !fact.startsWith("Bank with")) || /^(?:Hindu|Jain|Buddhist)\b/.test(fact) ? fact : fact.charAt(0).toLowerCase() + fact.slice(1));

/** The trip's update texts are cut at 500 characters (lib/agency.ts withUpdate); this stays under it */
export const MESSAGE_MAX = 480;

/**
 * A short list to send the group, the leader's own places first:
 *
 *   Toilets near City Palace:
 *   1. Clean toilets at the east gate, free (from your leader)
 *   2. Sulabh Complex, about 3 min walk, paid, 5 INR, Tue 6:00 AM to 10:00 PM
 *   Map places are from OpenStreetMap. Walking times are estimates.
 *
 * `weekday` (0 = Monday) adds that day's listed hours where the map has them.
 */
export function nearbyMessage(stopName: string, kind: NearbyKind, own: OwnPlace[], places: NearPlace[], opts: { weekday?: number; max?: number; unit?: DistanceUnit; /** Whose the own places are: a group of friends has no leader */ from?: string } = {}): string {
  const head = `${KINDS[kind].label} near ${stopName.trim() || "this stop"}:`;
  const foot = places.length ? "Map places are from OpenStreetMap. Walking times are estimates." : "";
  const rows = [
    ...own.filter((o) => o.kind === kind).map((o) => `${o.text} (${opts.from ?? "from your leader"})`),
    ...places
      .filter((p) => p.kind === kind)
      .map((p) => {
        const bits = [p.name, `${walkText(p.metres, opts.unit)} walk`, ...(p.facts ?? []).slice(0, 1).map((f) => inLine(kind, f))];
        if (p.hours) {
          const h = hoursLine(p.hours, opts.weekday);
          if (h !== "Hours unknown") bits.push(h.replace(/^Open /, "open ").replace(/^Closed /, "closed ").replace(/^Every /, "every "));
        }
        return bits.join(", ");
      }),
  ].slice(0, opts.max ?? 5);
  const lines = [head];
  for (let i = 0; i < rows.length; i++) {
    const line = `${i + 1}. ${rows[i]}`;
    if ([...lines, line, foot].join("\n").length > MESSAGE_MAX) break;
    lines.push(line);
  }
  if (foot) lines.push(foot);
  return lines.join("\n");
}

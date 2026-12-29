import { minutesOf } from "./dates";
import { leavingBy } from "./planWords";
import { arrivalMode, legMode, travelChip, type TravelMode } from "./travel";
import type { Stop } from "./types";

/**
 * Running late: which stops do not wait for the group. A train at 11:15 leaves at 11:15 however late everyone is.
 *
 * Narrower than a new order's rule (lib/planOrder.ts fixedStops), which also holds the stop before a train and the
 * one after it. Lunch before a train does move when the group is late, so here the stop itself has to be the ride:
 * the organiser marked it, a booking set it (Stop.leg), its name says so ("Train home", "Fly to Lukla"), or it is a
 * station, an airport or a jetty with that way of travelling on it. A tag "Train" on an ordinary stop can't say
 * whether the train leaves from there, so it holds nothing. Someone who turned Fixed time off has the last word.
 */
export const RIDES: (TravelMode | null | undefined)[] = ["train", "flight", "boat"];
const LEAVES_FROM = /\b(?:airport|station|junction|terminal|terminus|jetty|pier|port|harbou?r)\b/i;

export const keepsTime = (stop: Pick<Stop, "place" | "placeEn" | "leg" | "chips" | "fixedTime">): boolean => stop.fixedTime ?? isRide(stop);

/** The same with the stop that follows: an airport the group flies out of leaves at its time, though its name says only "JFK Airport" */
export const keepsTimeBefore = (stop: Stop, next: Stop | undefined): boolean => stop.fixedTime ?? (isRide(stop) || (!!next && legMode(stop, next) === "flight"));

/** The stop is a train, a flight or a boat itself */
export function isRide(stop: Pick<Stop, "place" | "placeEn" | "leg" | "chips">): boolean {
  if (stop.leg || RIDES.includes(arrivalMode(stop))) return true;
  const by = leavingBy(stop);
  if (by && by !== "bus") return true;
  const chip = travelChip(stop.chips);
  // A metro or a tram comes every few minutes
  return !!chip && RIDES.includes(chip.mode) && !/metro|subway|underground|tube|tram|streetcar|trolley|light rail|monorail|[ml]rt|bts|[su]-bahn|cable car|gondola|funicular|ropeway|water taxi|vaporetto/i.test(chip.word) && LEAVES_FROM.test(stop.placeEn || stop.place);
}

const BY = /\b(?:by|before)\s+(\d{1,2})(?:[:.]([0-5]\d))?(?:\s*([ap])\.?\s?m\b)?/gi;
const EARLY = /\b(\d+)\s*(min(?:ute)?s?|h(?:ou)?rs?)\s+(?:early|before|ahead|prior)\b/gi;
/** Longer before than this, a time in the words is about something else */
const ASKED_WITHIN = 3 * 60;

/** When the group has to be at a stop that does not wait: its time, or the earlier one its own words ask for ("Reach the station by 10:45 AM", "Be there 30 min early"). */
export function dueAt(stop: Pick<Stop, "time" | "note" | "noteEn" | "chips">): number {
  const planned = minutesOf(stop.time);
  const words = [stop.note, stop.noteEn, ...(stop.chips ?? []).map((c) => c.text)].filter(Boolean).join(" \n ");
  const asked: number[] = [];
  for (const [, h, m, half] of words.matchAll(BY)) if (m || half) asked.push((half ? (Number(h) % 12) + (half.toLowerCase() === "p" ? 12 : 0) : Number(h)) * 60 + Number(m ?? 0));
  for (const [, n, unit] of words.matchAll(EARLY)) asked.push(planned - Number(n) * (/^h/i.test(unit) ? 60 : 1));
  return Math.min(planned, ...asked.filter((t) => t < planned && t >= planned - ASKED_WITHIN));
}

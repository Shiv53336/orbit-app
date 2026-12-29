import { dayDate, dayWithoutDate, fmtSpan, fmtTime, fmtWeekdayMonthDay, minutesOf, toISODate, todayIndex } from "./dates";
import { tripMinutes } from "./tripClock";
import type { Stop, Trip } from "./types";

/**
 * When something on a trip is needed, in a few words, for the tickets on To-do and in the Vault.
 * "Now" is read where the trip is (lib/tripClock.ts), as on Plan.
 */
type TripDays = Pick<Trip, "startDate" | "days">;
/** A stop and the day it is on, 1 for the first: what useStopIndex() gives */
export interface StopAt {
  stop: Stop;
  day: number;
}

/** Minutes from now until a stop starts; below zero once it has started. A stop with no time counts as the end of its day. */
export function minutesTo(trip: TripDays, at: StopAt, now: Date): number {
  const start = at.stop.time ? minutesOf(at.stop.time) : 24 * 60 - 1;
  return (at.day - todayIndex(trip, now)) * 24 * 60 + start - tripMinutes(trip, now);
}

const weekday = (d: Date, how: "short" | "long") => d.toLocaleDateString("en-GB", { weekday: how });
/** Days from today to a trip day, where the trip is */
const daysTo = (trip: TripDays, day: number, now: Date) => day - todayIndex(trip, now);

/** "Today", "Wed 30" in the week around today, "Fri 22 Jan" further away. */
export function dayShort(trip: TripDays, day: number, now: Date): string {
  const n = daysTo(trip, day, now);
  if (n === 0) return "Today";
  const d = dayDate(trip, day);
  return Math.abs(n) < 7 ? `${weekday(d, "short")} ${d.getDate()}` : fmtWeekdayMonthDay(d);
}

/** "Today", "Tuesday 29 December". */
export function dayLong(trip: TripDays, day: number, now: Date): string {
  if (daysTo(trip, day, now) === 0) return "Today";
  const d = dayDate(trip, day);
  const iso = toISODate(d);
  return dayWithoutDate(d) ? fmtSpan(iso, iso) : `${weekday(d, "long")} ${fmtSpan(iso, iso)}`;
}

/** The day alone where more words follow it: "Today", "Wednesday" in the coming week, else "30 December". */
export function dayBrief(trip: TripDays, day: number, now: Date): string {
  const n = daysTo(trip, day, now);
  if (n === 0) return "Today";
  const d = dayDate(trip, day);
  const iso = toISODate(d);
  return n > 0 && n < 7 ? weekday(d, "long") : fmtSpan(iso, iso);
}

/** "Wed 30, 11:15 AM"; the day alone for a stop with no time. */
export function whenShort(trip: TripDays, at: StopAt, now: Date): string {
  const day = dayShort(trip, at.day, now);
  return at.stop.time ? `${day}, ${fmtTime(at.stop.time)}` : day;
}

/** From one trip day to another, in words: "27 to 30 December". */
export function spanOfDays(trip: Pick<Trip, "startDate">, from: number, to: number): string {
  return fmtSpan(toISODate(dayDate(trip, from)), toISODate(dayDate(trip, to)));
}


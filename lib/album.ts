import { tripPhase } from "./dates";
import { memberNow } from "./money";
import { greetName } from "./names";
import type { Member, Photo, Trip } from "./types";
import { going } from "./skipped";

/**
 * The photo album as pages of taped prints: which prints share a row, how each one is tilted, and the words
 * at the top. No drawing here (components/trip/photos).
 */

/** The same number for the same id, on every phone and every time */
export function idNumber(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

const TILT = [-1.4, 1.7, -2, 1.2, 2.1, -1.1, 1.5];
const TAPE = [-4, 3, -2, 5];

/** How a print lies on the page, in degrees, worked out from the photo's id so it never moves. A wide print leans less. */
export function printTilt(id: string, wide: boolean): { tilt: number; tape: number } {
  const n = idNumber(id);
  return { tilt: Math.round(TILT[n % TILT.length] * (wide ? 0.6 : 1) * 100) / 100, tape: TAPE[(n >>> 8) % TAPE.length] };
}

/** Width over height, as taken. Only a strip nobody could see anything in (a long panorama, a tall screenshot) is held back. */
export function printRatio(p: Pick<Photo, "width" | "height">): number {
  if (!(p.width > 0 && p.height > 0)) return 1;
  return Math.round(Math.min(3, Math.max(0.5, p.width / p.height)) * 1000) / 1000;
}

/** Wider than this takes a row of its own */
const WIDE = 1.2;

export interface PrintSpot<T> {
  photo: T;
  /** Across the page instead of half of it */
  wide: boolean;
}

/**
 * Prints on the page: wide photos get a row, the rest go in pairs, and one left over gets a row too. A photo
 * waiting for its pair lets a wide one go first, so no row has a gap.
 */
export function layPrints<T extends Pick<Photo, "width" | "height">>(photos: T[]): PrintSpot<T>[] {
  const out: PrintSpot<T>[] = [];
  let waiting: T | null = null;
  const last = photos.reduce((at, p, i) => (printRatio(p) > WIDE ? at : i), -1);
  photos.forEach((p, i) => {
    if (printRatio(p) > WIDE) {
      if (waiting && last < i) {
        out.push({ photo: waiting, wide: true });
        waiting = null;
      }
      out.push({ photo: p, wide: true });
    } else if (waiting) {
      out.push({ photo: waiting, wide: false }, { photo: p, wide: false });
      waiting = null;
    } else waiting = p;
  });
  if (waiting) out.push({ photo: waiting, wide: true });
  return out;
}

/** When it was taken, or added where the photo has no date */
export const takenOr = (p: Pick<Photo, "takenAt" | "uploadedAt">): number => p.takenAt ?? p.uploadedAt;

/** The album's days, the newest first, each with its photos from morning to night (`at`: lib/photoDay.ts placedAt). Photos without a day are left out. */
export function albumDays<T extends Pick<Photo, "day" | "takenAt" | "uploadedAt">>(photos: T[], at: (p: T) => number = takenOr): { day: number; items: T[] }[] {
  const by = new Map<number, T[]>();
  for (const p of photos) if (p.day !== null) by.set(p.day, [...(by.get(p.day) ?? []), p]);
  return [...by.entries()].sort((a, b) => b[0] - a[0]).map(([day, items]) => ({ day, items: items.sort((a, b) => at(a) - at(b) || a.uploadedAt - b.uploadedAt) }));
}

/** "From 4 of you", "From you", "From Asha" */
export function albumFrom(photos: Pick<Photo, "uploaderMemberId">[], meId: string, members: Pick<Member, "id" | "name">[]): string {
  const who = [...new Set(photos.map((p) => p.uploaderMemberId))];
  if (!who.length) return "";
  if (who.length > 1) return `From ${who.length} of you`;
  if (who[0] === meId) return "From you";
  const one = members.find((m) => m.id === who[0]);
  return one ? `From ${greetName(one.name)}` : "From one person";
}

/**
 * The part of a trip that has happened: the stops ticked off, while the trip is on. Null before and after the
 * trip, when nothing is ticked yet and when everything is, as then it is the same as the whole trip. A day with
 * photos has happened too, though nobody ticked its stops (lib/video/story.ts videoDays).
 */
export function soFar<T extends Pick<Trip, "startDate" | "days">>(trip: T, now: Date, photos: Pick<Photo, "day">[] = []): T | null {
  if (tripPhase(trip, now).phase !== "live") return null;
  const all = trip.days.reduce((n, d) => n + going(d.stops).length, 0);
  const days = trip.days.map((d) => ({ ...d, stops: going(d.stops).filter((s) => s.done) }));
  const seen = days.reduce((n, d) => n + d.stops.length, 0);
  return (seen > 0 || photos.some((p) => p.day !== null)) && seen < all ? { ...trip, days } : null;
}

/** Which of the photos on the page this is, so that no two of them sound the same */
export interface PhotoTurn {
  n: number;
  of: number;
  /** "Dec 29", where the page doesn't say the day itself */
  day?: string;
  /** It still needs a day: numbered among those, not in a day of the album */
  noDay?: boolean;
  /** "9:40 AM", for a photo that has its time */
  time?: string;
}

/**
 * A photo in words, for someone who can't see it: what is written on it or where it is, and whose it is. Never its
 * file name. Among others (`turn`), its number and time too: "Photo 3 of 12, 9:40 AM, by Vikram".
 */
export function photoSays(p: Pick<Photo, "caption" | "uploaderMemberId">, place: string, members: Pick<Member, "id" | "name">[], meId: string, turn?: PhotoTurn): string {
  const by = members.find((m) => m.id === p.uploaderMemberId);
  const which = turn ? `Photo ${turn.n} of ${turn.of}${turn.day ? ` on ${turn.day}` : turn.noDay ? " without a day" : ""}` : "Photo";
  const what = p.caption || (place ? `${which} at ${place}` : which);
  return `${what}${turn?.time ? `, ${turn.time}` : ""}, by ${p.uploaderMemberId === meId ? "you" : by ? greetName(by.name) : "a former member"}`;
}

/** "0:23" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The photos with each uploader as they are on the list now. Someone who left, came back and was linked to their earlier
 * name has a new row: their old photos said "Former member" and one person counted as two.
 */
export function photosNow(photos: Photo[], members: Pick<Member, "id" | "was">[]): Photo[] {
  if (!members.some((m) => m.was?.length)) return photos;
  return photos.map((p) => {
    const now = memberNow(members, p.uploaderMemberId);
    return now && now.id !== p.uploaderMemberId ? { ...p, uploaderMemberId: now.id } : p;
  });
}

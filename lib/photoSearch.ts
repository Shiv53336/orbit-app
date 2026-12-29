import { dayDate, hasDates } from "./dates";
import type { Day, Trip } from "./types";

/** Finding a photo by words (components/trip/PhotosTab.tsx): what is written on it, where, who took it, and its day. */

/** Small letters without accents: "Jose" finds José. Marks of other scripts stay, as they change the word */
export const plain = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const DAY_N = /^day\s*(\d{1,3})$/;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "monday", "mon 28", "28 dec", "december 28th", "28 dec 2026": every word is part of this date, and one at least says more than a number */
function isDate(q: string, d: Date): boolean {
  const words = q.split(/[\s,./-]+/).filter(Boolean);
  return (
    words.length > 0 &&
    words.every((w) => {
      const n = /^(\d{1,4})(?:st|nd|rd|th)?$/.exec(w);
      if (n) return +n[1] === d.getDate() || +n[1] === d.getFullYear();
      return w.length >= 3 && (MONTHS[d.getMonth()].startsWith(w) || WEEKDAYS[d.getDay()].startsWith(w) || (w === "sept" && d.getMonth() === 8));
    }) &&
    (words.length > 1 || !/^\d{3,}/.test(words[0]))
  );
}

/** Do these words find the photo? `texts`: what is said about it; `mine`: "you" and "me" find it too */
export function photoMatches(query: string, photo: { day: number | null; texts: (string | null | undefined)[]; mine: boolean }, trip: Pick<Trip, "startDate"> & { days: Pick<Day, "title" | "titleEn">[] }): boolean {
  const q = plain(query);
  if (!q) return true;
  const day = DAY_N.exec(q);
  if (day) return photo.day === +day[1];
  if (photo.mine && (q === "you" || q === "me" || q === "mine")) return true;
  if (photo.texts.some((t) => t && plain(t).includes(q))) return true;
  if (photo.day === null) return false;
  const d = trip.days[photo.day - 1];
  if ([d?.title, d?.titleEn].some((t) => t && plain(t).includes(q))) return true;
  return hasDates(trip) && isDate(q, dayDate(trip, photo.day));
}

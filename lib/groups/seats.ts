/**
 * Who sits where on the roll call screen: short names that still tell people apart, and an order that keeps room
 * mates together. Only for show: a count goes by member ids.
 *
 * Pure: no storage and no browser APIs.
 */
import { dropTitles, greetName } from "../names";
import type { Member, Trip } from "../types";

/** The most seats one drawn bus has. A bigger count is a bar: seats would be too small to read. */
export const SEATS_MAX = 60;

/**
 * What to write under each face: "Asha", or "Asha K" when two people are called Asha, or the whole name when that
 * is still the same for two.
 */
export function shortNames(people: Pick<Member, "id" | "name">[]): Map<string, string> {
  const count = (list: string[]) => {
    const n = new Map<string, number>();
    for (const x of list) n.set(x.toLowerCase(), (n.get(x.toLowerCase()) ?? 0) + 1);
    return n;
  };
  const first = people.map((m) => greetName(m.name));
  const firsts = count(first);
  const longer = people.map((m, i) => {
    if (firsts.get(first[i].toLowerCase()) === 1) return first[i];
    const words = dropTitles(m.name).split(" ").filter(Boolean);
    const last = words.length > 1 && words[words.length - 1] !== first[i] ? words[words.length - 1] : "";
    return last ? `${first[i]} ${[...last][0]}` : first[i];
  });
  const longers = count(longer);
  return new Map(people.map((m, i) => [m.id, longers.get(longer[i].toLowerCase()) === 1 ? longer[i] : m.name.trim().replace(/\s+/g, " ")]));
}

/** Room mates side by side, in the order of the first hotel's rooms; whoever has no room comes after. */
export function seatOrder(trip: Pick<Trip, "stays">, people: Member[]): Member[] {
  const byId = new Map(people.map((m) => [m.id, m]));
  const seated = new Set<string>();
  const out: Member[] = [];
  for (const id of trip.stays?.[0]?.rooms.flatMap((r) => r.members) ?? []) {
    const m = byId.get(id);
    if (!m || seated.has(id)) continue;
    seated.add(id);
    out.push(m);
  }
  return [...out, ...people.filter((m) => !seated.has(m.id))];
}

/** Getting on it is doing it: "Bus up to Tirumala", "Train home". A temple or a lunch is only done once the group is there. */
const RIDE = /\b(bus|coach|train|flight|boat|ferry|cab|taxi|jeep|drive|depart|departure|leave|transfer|pick[- ]?up)\b/i;

/** Whether "Let's go" ticks this stop off: its time has come, or it is the ride everyone just got on. */
export function doneByLeaving(stop: { place: string; placeEn?: string }, here: boolean): boolean {
  return here || RIDE.test(stop.placeEn ?? stop.place) || RIDE.test(stop.place);
}

const LINKS = /\s+(?:by|the|to|of|at|and|in|on|for|with|from|via|a|an|&)$/i;

/** The first `max` signs of a name written without spaces (Thai, Chinese), with dots: never half a letter with its mark missing */
function cutInside(name: string, max: number): string {
  const signs = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name)].map((s) => s.segment) : [...name];
  let out = "";
  for (const s of signs) {
    if (out.length + s.length > max - 1) break;
    out += s;
  }
  return `${out.trimEnd()}…`;
}

/** A stop's name as the name of a roll call: whole when it fits, else its first part, cut between words and never after "by the". */
export function labelFor(place: string, max: number): string {
  const full = place.trim();
  if (full.length <= max) return full;
  let out = full.split(/\s[—–-]\s|,|\(/)[0].trim() || full;
  if (out.length > max) {
    const whole = out.slice(0, max + 1).replace(/\s+\S*$/, "");
    if (whole.length > max) return cutInside(out, max);
    out = whole;
  }
  while (LINKS.test(out)) out = out.replace(LINKS, "");
  return out;
}

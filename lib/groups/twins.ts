/**
 * Two travellers with the same name on one trip. Every place where one of them is picked (a room, a ticket, whose
 * ID came in) has to say which one it is: by the end of their mobile number, or by their place on the list.
 */
import { dropTitles, greetName, nameWords } from "../names";
import { recordOf } from "../people";
import type { Member, Trip } from "../types";

/** A few words for each traveller who shares a name with another: "number ends 0037", "2nd on the list". */
export function twinNotes(trip: Pick<Trip, "members" | "people">, people: Member[] = trip.members): Map<string, string> {
  const byName = new Map<string, Member[]>();
  for (const m of people) {
    const key = nameWords(m.name).join(" ");
    if (key) byName.set(key, [...(byName.get(key) ?? []), m]);
  }
  const out = new Map<string, string>();
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    const tails = same.map((m) => recordOf(trip, m.id).phone.replace(/\D/g, "").slice(-4));
    same.forEach((m, i) => {
      const unique = tails[i].length === 4 && tails.filter((t) => t === tails[i]).length === 1;
      out.set(m.id, unique ? `number ends ${tails[i]}` : `${ordinal(i + 1)} on the list`);
    });
  }
  return out;
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** First names for a row of small faces: "Asha", and "Asha K" or "Asha 0037" when another Asha stands beside them. */
export function shortNames(people: Member[], notes: Map<string, string>): Map<string, string> {
  const words = (m: Member) => dropTitles(m.name).split(/\s+/);
  const count = (f: (m: Member) => string) => {
    const n = new Map<string, number>();
    for (const m of people) n.set(f(m).toLowerCase(), (n.get(f(m).toLowerCase()) ?? 0) + 1);
    return (m: Member) => n.get(f(m).toLowerCase()) ?? 0;
  };
  // What they are called: "Wan Nur Aisyah" is not "Wan"
  const first = (m: Member) => greetName(m.name);
  const withInitial = (m: Member) => (words(m).length > 1 ? `${first(m)} ${words(m).at(-1)![0]}` : first(m));
  const firsts = count(first);
  const initials = count(withInitial);
  return new Map(
    people.map((m) => {
      if (firsts(m) < 2) return [m.id, first(m)];
      if (initials(m) < 2) return [m.id, withInitial(m)];
      return [m.id, notes.has(m.id) ? `${first(m)} ${notes.get(m.id)!.replace(/^number ends /, "").replace(/ on the list$/, "")}` : m.name];
    }),
  );
}

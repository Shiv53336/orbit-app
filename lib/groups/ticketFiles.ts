/**
 * "One each": many ticket files, each for one traveller. The name in a file's own name says whose it is
 * ("Asha_Kulkarni-S5.pdf"). Nothing inside the file is read and nothing leaves the phone.
 *
 * Plain matching only: a file belongs to someone when every word of their name is in the file's name, and to
 * nobody when two people fit equally well. What is not certain is left for a person to pick, with the likely
 * ones first. The screen shows every match before anything is shared (components/agency/people/OneEach.tsx).
 */
import { nameWords } from "../names";
import type { Member } from "../types";

export interface FileMatch {
  /** The one traveller the file's name fits, or null: someone has to pick */
  memberId: string | null;
  /** Without a match: travellers one or more words fit, best first */
  maybe: string[];
}

/** "bin", "binti", "s/o": what follows is a parent's name, and files often leave it out */
const CHILD_OF = new Set(["bin", "binti", "bt", "bte", "ibn", "bint", "a/l", "a/p", "s/o", "d/o", "w/o", "anak"]);

/** The words of a file's name: "AshaKulkarni_S5-14.pdf" is asha, kulkarni, s5, 14. */
export function fileWords(fileName: string): Set<string> {
  const spaced = fileName
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    // A number glued to a name ("Asha1") is not part of it
    .replace(/(\p{L})(\d)|(\d)(\p{L})/gu, "$1$3 $2$4")
    .replace(/[^\p{L}\p{M}\p{N}'’]+/gu, " ");
  return new Set(nameWords(spaced));
}

/** A person's name as it may stand in a file's name: whole, and without the parent's name after "bin" or "s/o". */
function ways(name: string): string[][] {
  const all = nameWords(name);
  const cut = all.findIndex((w, i) => i > 0 && CHILD_OF.has(w));
  const whole = all.filter((w) => !CHILD_OF.has(w)).flatMap((w) => w.split("/")).filter(Boolean);
  return cut > 0 ? [whole, all.slice(0, cut)] : [whole];
}

/** Whose each file is, in the order the files were given. */
export function matchFiles(fileNames: string[], people: Member[]): FileMatch[] {
  const named = people.map((m) => ({ id: m.id, ways: ways(m.name) }));
  return fileNames.map((fileName) => {
    const words = fileWords(fileName);
    // The most words of their name that are all there: "Asha Patil Kulkarni" is a better fit than "Asha Patil"
    const full = named
      .map((p) => ({ id: p.id, w: p.ways.filter((w) => w.length > 0 && w.every((x) => words.has(x))).sort((a, b) => b.length - a.length)[0] ?? [] }))
      .filter((p) => p.w.length > 0);
    const best = Math.max(0, ...full.map((p) => p.w.length));
    const top = full.filter((p) => p.w.length === best);
    // Two different people named in one file ("Ravi Shah, booked by Asha Patil Kulkarni"): it could be either's
    const others = top.length === 1 && full.some((p) => p !== top[0] && p.w.some((x) => !top[0].w.includes(x)));
    const some = named
      .map((p) => ({ id: p.id, n: p.ways[0].filter((w) => w.length > 1 && words.has(w)).length }))
      .filter((p) => p.n > 0)
      .sort((a, b) => b.n - a.n)
      .map((p) => p.id);
    // One word on its own ("Asha.pdf") is only sure for someone who has one name, when nobody else has it too
    const sure = top.length === 1 && !others && (best > 1 || some.length === 1);
    return sure ? { memberId: top[0].id, maybe: [] } : { memberId: null, maybe: some.slice(0, 6) };
  });
}

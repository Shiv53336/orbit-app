/**
 * "One each": many ticket files, each for one traveller. The name in a file's own name says whose it is
 * ("Asha_Kulkarni-S5.pdf"). Nothing inside the file is read and nothing leaves the phone.
 *
 * A wrong match shows someone's ticket to a stranger, so a file is matched only when nothing speaks against it:
 *  - the whole name on the list stands in the file's name, its words side by side and in order;
 *  - nobody else on the trip could be meant: not a person of the same name, not a longer name that holds the same
 *    words, not an initial that fits ("R Kale" beside "Ravi Kale");
 *  - no other word in the file's name could belong to a name.
 * Everything else is left for a person to pick, the likely ones first. The screen lists every match before
 * anything is sent (components/agency/people/OneEach.tsx).
 */
import { nameWords } from "../names";
import type { Member } from "../types";

export interface FileMatch {
  /** The one traveller the file's name fits, or null: someone has to pick */
  memberId: string | null;
  /** Without a match: the few it fits best, the likeliest first */
  maybe: string[];
}

/** Words that stand on tickets and are nobody's name. One that is also a traveller's name is read as a name. */
const TICKET_WORDS = new Set(
  (
    "ticket tickets eticket pass passes boarding booking confirmation confirmed voucher train rail railway irctc bus coach flight air airlines ferry boat cruise entry temple darshan museum show " +
    "seat seats berth lower upper middle side window aisle sleeper ac class platform gate pnr no nr number copy final new scan scanned img image photo pdf doc document print page whatsapp " +
    "go going onward outbound out return ret back adult adults child children infant male female mr mrs ms miss mx dr prof shri shree smt kumari master " +
    "jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december mon tue wed thu fri sat sun am pm"
  ).split(" "),
);

/** One word, or two joined by a capital: "AshaKulkarni" is asha, kulkarni. A number glued to a word is taken off it. */
const spaced = (text: string, camel: boolean) =>
  (camel ? text.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2") : text)
    // "Asha1" is Asha; "S5" and "B2" stay whole, or the coach would leave a loose S that reads as an initial
    .replace(/(\p{L}{2,})(\d)/gu, "$1 $2")
    .replace(/(\d)(\p{L}{2,})/gu, "$1 $2")
    .replace(/[^\p{L}\p{M}\p{N}'’]+/gu, " ");

/** The words of a file's name, in order: "AshaKulkarni_S5-14.pdf" is asha, kulkarni, s5, 14. */
export function fileWords(fileName: string): string[] {
  return nameWords(spaced(fileName.replace(/\.[A-Za-z0-9]{1,5}$/, ""), true));
}

const isWord = (w: string) => [...w].length > 1 && !/\d/.test(w);

interface Named {
  id: string;
  /** The name as it may be written: "McDonald" is one word or two */
  ways: string[][];
  words: string[];
  /** Without single letters: only these can say who it is */
  full: string[];
  initials: string[];
  /** Another person has this name, or Orbit put a number after it to tell two apart ("Asha Patil 2") */
  shared: boolean;
}

function namesOf(people: Member[]): Named[] {
  const plain = (m: Member) => m.name.replace(/\s+\d+\s*$/, "");
  const key = (m: Member) => nameWords(plain(m)).join("");
  const count = new Map<string, number>();
  for (const m of people) count.set(key(m), (count.get(key(m)) ?? 0) + 1);
  return people.map((m) => {
    const ways = [nameWords(spaced(plain(m), false)), nameWords(spaced(plain(m), true))];
    const words = ways[0];
    return { id: m.id, ways, words, full: [...new Set(ways.flat())].filter(isWord), initials: words.filter((w) => [...w].length === 1 && !/\d/.test(w)), shared: plain(m) !== m.name || (count.get(key(m)) ?? 0) > 1 };
  });
}

const holds = (words: string[], run: string[]) => run.length > 0 && words.some((_, i) => run.every((w, j) => words[i + j] === w));

/**
 * Whether a file with these words could just as well be meant for `other`: their name holds all of `me`'s, or all
 * that is written of theirs stands in the file and each initial has a word to stand for.
 */
function couldBe(other: Named, me: Named, file: string[]): boolean {
  if (me.words.filter(isWord).every((w) => other.full.includes(w))) return true;
  const own = other.words.filter(isWord);
  if (!own.length || !own.every((w) => file.includes(w))) return false;
  return other.initials.every((i) => file.some((w) => isWord(w) && !own.includes(w) && w.startsWith(i)));
}

/** Whose each file is, in the order the files were given. `known`: words of the trip itself, such as its places. */
export function matchFiles(fileNames: string[], people: Member[], known: string[] = []): FileMatch[] {
  const named = namesOf(people);
  const inNames = new Set(named.flatMap((p) => p.full));
  const files = fileNames.map(fileWords);
  const places = new Set(known.flatMap(fileWords));
  // A word that most of the files share is what they are for ("Rajdhani"), not whose they are
  const seen = new Map<string, number>();
  for (const words of files) for (const w of new Set(words)) seen.set(w, (seen.get(w) ?? 0) + 1);
  const idle = (w: string) => !isWord(w) || (!inNames.has(w) && (TICKET_WORDS.has(w) || places.has(w) || (files.length > 2 && seen.get(w)! * 2 > files.length)));

  return files.map((words) => {
    // One word is too little to go by: "Goa entry.pdf" is not for a traveller called Goa
    const hits = named.filter((p) => !p.shared && p.words.filter(isWord).length > 1 && p.ways.some((way) => holds(words, way)));
    const me = hits.length === 1 ? hits[0] : null;
    if (me && words.every((w) => me.full.includes(w) || idle(w)) && !named.some((p) => p !== me && couldBe(p, me, words))) return { memberId: me.id, maybe: [] };
    const joined = words.join("");
    // The ones it fits best, and anyone whose whole name is in it: whoever shares just a first name is not offered
    const fits = named.map((p) => ({ id: p.id, whole: p.words.some(isWord) && p.words.every((w) => !isWord(w) || words.includes(w)), n: p.words.filter((w) => isWord(w) && words.includes(w)).length + (p.words.length > 1 && joined.includes(p.words.join("")) ? 0.5 : 0) }));
    const best = Math.floor(Math.max(0, ...fits.map((p) => p.n)));
    return {
      memberId: null,
      maybe: fits
        .filter((p) => p.n > 0 && (p.whole || p.n >= best))
        .sort((x, y) => y.n - x.n)
        .slice(0, 6)
        .map((p) => p.id),
    };
  });
}

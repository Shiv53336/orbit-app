/**
 * People's names: how long one may be, how to greet someone, and when two spellings are the same person.
 * Pure, with no imports, so the app and the invite function share it.
 */

/**
 * The longest name Orbit keeps for a traveller or member. Screens wrap or shorten what they show;
 * the stored name is never cut shorter than this ("Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli" is 46).
 */
export const NAME_MAX = 100;

/** Words in front of a name that are not the name. Compared in lower case without dots or apostrophes. */
const TITLES = new Set([
  ...["dr", "mr", "mrs", "ms", "miss", "mx", "prof", "professor", "sir", "madam", "mdm", "rev", "capt", "col", "maj"],
  ...["haji", "hajjah", "hajah", "hj", "hjh", "tuan", "puan", "encik", "cik", "datuk", "dato", "datin", "ustaz", "ustazah", "sheikh", "shaikh"],
  ...["shri", "shree", "smt", "shrimati", "sushri", "kumari"],
]);

/**
 * First words that are part of a name but not what the person is called: family or honour names
 * (Nik, Wan, Syed), and names that come before the one in use (Muhammad Faiz, Nur Aisyah, Abdul Rahman).
 */
const NOT_CALLED = new Set([
  ...["nik", "wan", "syed", "sayyid", "sharifah", "syarifah", "tengku", "tunku", "raja", "che", "megat", "abang", "awang", "dayang", "siti", "nur", "nurul", "noor", "nor"],
  ...["muhammad", "mohammad", "mohammed", "mohamed", "mohamad", "muhamad", "mohd", "muhd", "md", "abdul", "abd", "abu", "al", "el"],
  ...["de", "van", "von", "da", "di", "le", "la"],
]);

/** "bin", "binti", "s/o": what follows is a parent's name */
const CHILD_OF = new Set(["bin", "binti", "bt", "bte", "ibn", "bint", "a/l", "a/p", "s/o", "d/o", "w/o", "anak"]);

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const bare = (word: string) => fold(word).replace(/[.'’`]/g, "");
const words = (name: string) =>
  name
    .trim()
    // "Dr.Henry" is two words
    .replace(/^(\p{L}{2,8})\.(?=\p{L})/u, "$1. ")
    .split(/\s+/)
    .filter(Boolean);

/** The name without "Dr.", "Mrs", "Haji", "Shri" in front. A title standing alone is kept. */
export function dropTitles(name: string): string {
  const w = words(name);
  let i = 0;
  while (i < w.length - 1 && TITLES.has(bare(w[i]))) i++;
  return w.slice(i).join(" ");
}

/**
 * What to call someone in a message: "Henry" for "Dr. Henry Whitfield", "Asha" for "Asha Kulkarni".
 * When the first word is not what they are called (an initial, "Nik", "Muhammad"), or there is a title and one name
 * ("Dr. Whitfield"), the name is used as written, without the parent's name: guessing wrong is ruder than being formal.
 */
export function greetName(name: string): string {
  // "😀 Priya" is Priya; a name of signs only stays as it is
  const said = words(name).filter((x) => /[\p{L}\p{N}]/u.test(x));
  const full = (said.length ? said : words(name)).join(" ");
  const w = dropTitles(full).split(" ").filter(Boolean);
  if (w.length <= 1) return full;
  const first = bare(w[0]);
  const sure = first.length > 1 && !NOT_CALLED.has(first) && !w[0].includes(",");
  if (sure) return w[0];
  const cut = w.findIndex((x, i) => i > 0 && CHILD_OF.has(fold(x)));
  return (cut > 0 ? w.slice(0, cut) : w).join(" ");
}

/** The one letter in someone's circle: the first letter of the name, or its first sign when there is none ("😀"). */
export function initialOf(name: string): string {
  // "Dr. Priya" is P: half a group of travellers can be "Mrs" or "Shri"
  const letter = dropTitles(name).match(/[\p{L}\p{N}]/u)?.[0];
  return (letter ?? firstSign(name.trim()) ?? "?").toUpperCase();
}
/** A sign can be several characters long (a flag, a family): cut in half it shows as a box */
function firstSign(s: string): string | undefined {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) for (const { segment } of new Intl.Segmenter().segment(s)) return segment;
  return [...s][0];
}

/** "Asha, Ravi and Mei", or for a big group "Asha, Ravi and 36 others" */
export function namesInShort(names: string[]): string {
  const first = names.map(greetName);
  if (first.length > 3) return `${first[0]}, ${first[1]} and ${first.length - 2} others`;
  return first.length > 1 ? `${first.slice(0, -1).join(", ")} and ${first[first.length - 1]}` : (first[0] ?? "");
}

/** The words of a name for comparing: no titles, capitals, accents or punctuation. */
export function nameWords(name: string): string[] {
  return dropTitles(name)
    .split(" ")
    .map((x) => bare(x).replace(/[^\p{L}\p{N}/]/gu, ""))
    .filter(Boolean);
}

/** The same name, whatever the capitals, spacing or title: "Mrs. Asha  KULKARNI" is "asha kulkarni". */
export function sameName(a: string, b: string): boolean {
  const x = nameWords(a).join("");
  return !!x && x === nameWords(b).join("");
}

/** The person's own names, without the parent's: "wan nur aisyah humaira" of "… binti Wan Mohd Zulkifli". */
function ownWords(name: string): string[] {
  const w = nameWords(name);
  const cut = w.findIndex((x, i) => i > 0 && CHILD_OF.has(x));
  return cut > 0 ? w.slice(0, cut) : w;
}

/**
 * How many words two names share when every word of the shorter one is in the longer one, in the same order:
 * 3 for "Wan Nur Aisyah" and "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli". 0 when they do not fit.
 * A parent's name after "bin" or "binti" does not count: a father is not his son.
 */
export function nameOverlap(a: string, b: string): number {
  const x = ownWords(a);
  const y = ownWords(b);
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (!short.length) return 0;
  let at = 0;
  for (const word of short) {
    const found = long.indexOf(word, at);
    if (found < 0) return 0;
    at = found + 1;
  }
  return short.length;
}

/** Whether what was typed in a search box finds this person: every word typed is in the name, or the digits are in the number. */
export function findsPerson(query: string, name: string, phone = ""): boolean {
  const q = fold(query).trim();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3 && !/\p{L}/u.test(q)) return phone.replace(/\D/g, "").includes(digits);
  const hay = fold(name);
  return q.split(/\s+/).every((part) => hay.includes(part));
}

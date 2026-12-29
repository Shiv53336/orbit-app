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

/**
 * Family names that stand in front in Vietnam, Korea and China: "Hi Nguyen" is like calling someone "Hi Smith". Which of
 * the other words is the one in use can't be told, and Kim or Lee may be a first name too: the whole name is right for all.
 */
const FAMILY_FIRST = new Set([
  ...["nguyen", "tran", "pham", "huynh", "hoang", "phan", "vu", "vo", "dang", "bui", "do", "ho", "ngo", "duong", "ly", "dinh", "truong", "luong", "luu", "trinh", "dao", "doan", "vuong", "ta"],
  ...["kim", "lee", "yi", "park", "bak", "choi", "jung", "jeong", "chung", "kang", "cho", "yoon", "yun", "jang", "lim", "han", "oh", "shin", "seo", "kwon", "hwang", "ahn", "song", "hong", "yoo", "ko", "moon", "bae", "baek", "nam", "noh"],
  ...["wang", "li", "zhang", "liu", "chen", "yang", "huang", "zhao", "wu", "zhou", "xu", "sun", "ma", "zhu", "hu", "guo", "he", "lin", "gao", "luo", "zheng", "liang", "xie", "tang", "deng", "cao", "peng", "zeng", "xiao", "tian", "dong", "pan", "yuan", "cai", "jiang", "yu", "du", "ye", "cheng", "wei", "su", "lu", "ding", "ren", "shen", "yao", "cui", "zhong"],
  ...["wong", "chan", "cheung", "lau", "leung", "ng", "kwok", "lam", "chow", "tsang", "yip", "tan", "ong", "goh", "teo", "koh", "chua", "hsu", "tsai", "yeh"],
]);
/** Names in these letters are written with the family name first */
const FAMILY_FIRST_LETTERS = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** "bin", "binti", "s/o": what follows is a parent's name */
const CHILD_OF = new Set(["bin", "binti", "bt", "bte", "ibn", "bint", "a/l", "a/p", "s/o", "d/o", "w/o", "anak"]);

/** Letters that are one sign with their stroke or tail, so taking accents off leaves them as they are */
const PLAIN: Record<string, string> = { ł: "l", ø: "o", đ: "d", ð: "d", ß: "ss", æ: "ae", œ: "oe", þ: "th", ħ: "h", ŧ: "t", ı: "i", ŋ: "n" };
/** Marks that may be written or left out in the same name: accents, the dot under a Hindi or Bengali letter, short vowels in Arabic and Hebrew */
const OPTIONAL_MARKS = /[\u0300-\u036f\u093c\u09bc\u0a3c\u0abc\u0b3c\u064b-\u065f\u0670\u0591-\u05c7]/g;

/** A name for comparing: "Łukasz" and "lukasz", "Søren" and "soren", "José" and "jose" are the same. */
export const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(OPTIONAL_MARKS, "")
    .toLowerCase()
    .replace(/[łøđðßæœþħŧıŋ]/g, (c) => PLAIN[c]);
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
 * When the first word is not what they are called (an initial, "Nik", "Muhammad", the family name in "Nguyễn Văn An"), or there is a title and one name
 * ("Dr. Whitfield"), the name is used as written, without the parent's name: guessing wrong is ruder than being formal.
 */
export function greetName(name: string): string {
  // "😀 Priya" is Priya; a name of signs only stays as it is
  const said = words(name).filter((x) => /[\p{L}\p{N}]/u.test(x));
  const full = (said.length ? said : words(name)).join(" ");
  const w = dropTitles(full).split(" ").filter(Boolean);
  if (w.length <= 1) return full;
  const first = bare(w[0]);
  const sure = first.length > 1 && !NOT_CALLED.has(first) && !FAMILY_FIRST.has(first) && !FAMILY_FIRST_LETTERS.test(w[0]) && !w[0].includes(",");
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

/**
 * The words of a name for comparing: no titles, capitals, accents or punctuation. The vowel signs of Hindi, Tamil or
 * Thai stay: without them सीता and सती are the same name.
 */
export function nameWords(name: string): string[] {
  return dropTitles(name)
    .split(" ")
    .map((x) => bare(x).replace(/[^\p{L}\p{M}\p{N}/]/gu, ""))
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

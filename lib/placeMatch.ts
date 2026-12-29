import { haversineKm } from "./haversine";
import type { LatLng } from "./types";

/**
 * Is this map place the one the plan means? The open map answers a search with whatever comes closest, so "Dinner"
 * found a town called Dinner in the Caribbean, and a temple's name its namesake in the next state. A hit counts only
 * when its name says what the plan says, in one spelling or another, and it stands where the plan is.
 */

/** Words that say nothing about which place it is */
const SMALL = new Set("the of and at in on to for a an near de la le les el los las di da do dos das del della du des al ul sri shri shree sree lord swamy swami temple mandir kovil koil devasthanam devi darshan jyotirlinga linga".split(" "));
/** What kind of place it is: it helps to choose, and is all there is in "Fish Market" */
const KIND = new Set(
  "temple mandir church cathedral basilica mosque masjid monastery shrine beach fort palace museum lake river falls waterfall waterfalls garden gardens park market bazaar bazar bridge tower statue memorial monument cave caves island airport station railway junction hotel resort lodge hostel ghat hill hills gate square plaza zoo aquarium dam port harbour harbor jetty university stadium complex centre center viewpoint point rock house hall castle ruins".split(" "),
);

export const wordsOf = (s: string): string[] =>
  s
    .normalize("NFD")
    .replace(/\p{M}+/gu, (m) => (/[̀-ͯ]/.test(m) ? "" : m))
    .toLowerCase()
    .replace(/['’`´]/g, "")
    .replace(/\bst\b\.?/g, "saint")
    .replace(/\bmt\b\.?/g, "mount")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

/** The words that tell this place from others; the kind of place when there are no others. */
export function coreOf(name: string): string[] {
  const all = wordsOf(name);
  const core = all.filter((w) => !SMALL.has(w) && !KIND.has(w));
  return core.length ? core : all.filter((w) => KIND.has(w) && w !== "temple" && w !== "mandir");
}

/** How a name sounds: Srikalahasteeswara and Srikalahastiswara are one temple, Kanniyakumari and Kanyakumari one town. */
export function soundOf(word: string): string {
  return word
    .replace(/ph/g, "f")
    .replace(/[ckq]h?/g, "k")
    .replace(/[wv]/g, "v")
    .replace(/[zs]h?/g, "s")
    .replace(/h/g, "")
    .replace(/y/g, "i")
    .replace(/(?!^)[aeiou]/g, "")
    .replace(/(.)\1+/g, "$1");
}

function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** 1 for the same letters, a little less for the same sound, less again for a letter or two apart, 0 for another word. */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const short = Math.min(a.length, b.length);
  if (short < 4) return 0;
  const [x, y] = [soundOf(a), soundOf(b)];
  if (x === y && x.length >= 3) return 0.95;
  const most = short >= 9 ? 2 : short >= 5 ? 1 : 0;
  if (most && a[0] === b[0] && apart(a, b, most) <= most) return 0.9;
  // Ranganatha and Ranganathaswamy, Mahanandi and Mahanandeeswara are not one word, but their long beginnings are shared
  let same = 0;
  while (same < short && a[same] === b[same]) same++;
  return same >= 7 && same / Math.max(a.length, b.length) >= 0.6 ? 0.9 : 0;
}

export const sameWord = (a: string, b: string): boolean => likeness(a, b) > 0;

/**
 * How well a map place's name says what the plan calls it, 0 to 1: the share of the plan's telling words that are in it,
 * a little less for each telling word of its own ("Srisailam Dam" is not Srisailam), a little more for the same kind.
 */
export function nameFit(hit: string, wanted: string): number {
  const want = coreOf(wanted);
  const has = coreOf(hit);
  if (!want.length || !has.length) return 0;
  const joined = has.join("");
  const found = want.map((w) => Math.max(...has.map((h) => likeness(w, h)), w.length >= 5 && joined.includes(w) ? 0.95 : 0));
  const total = found.reduce((t, x) => t + x, 0);
  if (!total) return want.length > 1 && sameWord(want.join(""), joined) ? 0.95 : 0;
  const extra = has.filter((h) => !want.some((w) => sameWord(w, h))).length;
  const kinds = (s: string) => wordsOf(s).filter((w) => KIND.has(w));
  const [wk, hk] = [kinds(wanted), kinds(hit)];
  const kind = wk.length && hk.length ? (wk.some((w) => hk.includes(w)) ? 0.05 : -0.1) : hk.length && !wk.length ? -0.1 : 0;
  return Math.max(0, Math.min(1, total / want.length - 0.08 * Math.min(extra, 4) + kind));
}

/** Is any of these words (a town, a state) in the hit's own address? */
export const inArea = (area: string, words: string): boolean => {
  const has = wordsOf(area);
  const want = wordsOf(words);
  return want.length > 0 && want.every((w) => has.some((h) => sameWord(w, h)));
};

export const nearAny = (at: LatLng, spots: LatLng[], km: number): boolean => spots.some((p) => haversineKm(p, at) <= km);

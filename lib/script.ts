/**
 * Which language a piece of text is written in, as far as its letters tell. Orbit's own words are English and the page
 * says so, but plans come in every language: without a mark a screen reader reads हिंदी or 日本語 with an English voice
 * (or skips it), and Arabic, Urdu and Hebrew lines are laid out from the wrong side. Pure.
 *
 * Only by script: a French or Turkish plan uses the same letters as English and can't be told apart here.
 */

const SCRIPTS: [name: string, letters: RegExp, code: string][] = [
  ["devanagari", /\p{Script=Devanagari}/gu, "hi"],
  ["bengali", /\p{Script=Bengali}/gu, "bn"],
  ["gurmukhi", /\p{Script=Gurmukhi}/gu, "pa"],
  ["gujarati", /\p{Script=Gujarati}/gu, "gu"],
  ["oriya", /\p{Script=Oriya}/gu, "or"],
  ["tamil", /\p{Script=Tamil}/gu, "ta"],
  ["telugu", /\p{Script=Telugu}/gu, "te"],
  ["kannada", /\p{Script=Kannada}/gu, "kn"],
  ["malayalam", /\p{Script=Malayalam}/gu, "ml"],
  ["sinhala", /\p{Script=Sinhala}/gu, "si"],
  ["arabic", /\p{Script=Arabic}/gu, "ar"],
  ["hebrew", /\p{Script=Hebrew}/gu, "he"],
  ["thai", /\p{Script=Thai}/gu, "th"],
  ["lao", /\p{Script=Lao}/gu, "lo"],
  ["khmer", /\p{Script=Khmer}/gu, "km"],
  ["myanmar", /\p{Script=Myanmar}/gu, "my"],
  ["tibetan", /\p{Script=Tibetan}/gu, "bo"],
  ["georgian", /\p{Script=Georgian}/gu, "ka"],
  ["armenian", /\p{Script=Armenian}/gu, "hy"],
  ["ethiopic", /\p{Script=Ethiopic}/gu, "am"],
  ["greek", /\p{Script=Greek}/gu, "el"],
  ["cyrillic", /\p{Script=Cyrillic}/gu, "ru"],
  ["hangul", /\p{Script=Hangul}/gu, "ko"],
  ["kana", /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, "ja"],
  ["han", /\p{Script=Han}/gu, "zh"],
];

/** Languages that share a script: the plan's own language (Trip.planLanguage) says which one it is */
const SHARED: Record<string, Record<string, string>> = {
  devanagari: { marathi: "mr", hindi: "hi", nepali: "ne", konkani: "kok", sanskrit: "sa" },
  bengali: { bengali: "bn", assamese: "as" },
  arabic: { arabic: "ar", urdu: "ur", persian: "fa", farsi: "fa", pashto: "ps", sindhi: "sd", kurdish: "ckb" },
  hebrew: { hebrew: "he", yiddish: "yi" },
  cyrillic: { russian: "ru", ukrainian: "uk", bulgarian: "bg", serbian: "sr", macedonian: "mk", belarusian: "be", kazakh: "kk", mongolian: "mn" },
  han: { japanese: "ja", chinese: "zh", mandarin: "zh", cantonese: "yue", "simplified chinese": "zh-Hans", "traditional chinese": "zh-Hant" },
};

/** Any letter that isn't one of ours: most of what the app shows ends here */
const OTHER = /[\u0370-\u1fff\u2d00-\u2dff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\ufb1d-\ufefc]/;
export const hasOtherScript = (text: string): boolean => OTHER.test(text);

export interface TextLanguage {
  lang: string;
  rtl: boolean;
}

/** The language of `text`, or null when most of it is in the letters English uses. `hint`: the plan's language by name. */
export function textLanguage(text: string, hint?: string): TextLanguage | null {
  if (!hasOtherScript(text)) return null;
  const all = text.match(/[\p{L}\p{M}]/gu)?.length ?? 0;
  const found = SCRIPTS.map(([name, letters, code]) => ({ name, code, n: text.match(letters)?.length ?? 0 })).filter((s) => s.n);
  // Japanese is written with both
  const kana = found.find((s) => s.name === "kana");
  const han = found.find((s) => s.name === "han");
  if (kana && han) {
    kana.n += han.n;
    han.n = 0;
  }
  const most = found.sort((a, b) => b.n - a.n)[0];
  if (!most || most.n * 2 < all) return null;
  const known = SHARED[most.name]?.[hint?.trim().toLowerCase() ?? ""];
  return { lang: known ?? own(most.name, text) ?? most.code, rtl: most.name === "arabic" || most.name === "hebrew" };
}

/** Letters only one of the languages of a script has */
function own(script: string, text: string): string | undefined {
  if (script === "arabic") return /[ٹڈڑںےہھ]/.test(text) ? "ur" : /[پچژگیک]/.test(text) ? "fa" : undefined;
  if (script === "cyrillic") return /[іїєґ]/i.test(text) ? "uk" : undefined;
  if (script === "devanagari") return /ळ/.test(text) ? "mr" : undefined;
  return undefined;
}

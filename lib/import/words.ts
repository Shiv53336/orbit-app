/**
 * Words the offline reader (parse.ts) knows, by language. This file is data only:
 * to teach the reader another language, add its words to the lists below. Matching ignores
 * capitals, and a word only counts when it stands alone (not inside a longer word).
 *
 * English lives in parse.ts and is tried first, so nothing here changes how an English plan is read.
 * Keep out words that also start ordinary English stop names ("sham" would eat "Sham Shui Po").
 */

/** The word before a day's number: "Day 3", "Hari 3", "Jour 3", "Tag 3", "दिन 3". */
export const DAY_WORDS: Record<string, string[]> = {
  English: ["day", "d"],
  "Malay, Indonesian": ["hari ke-", "hari ke", "hari"],
  "Hindi, Nepali": ["din", "दिन"],
  Marathi: ["divas", "diwas", "दिवस"],
  "Spanish, Portuguese": ["día", "dia"],
  French: ["jour", "j"],
  German: ["tag"],
  Arabic: ["اليوم", "يوم"],
  Italian: ["giorno"],
};

/** A day's number as a word: "Day One", "Day Two" */
export const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];

/** Chinese and Japanese number a day around the figure: "第1天", "第一天", "1日目" */
export const CJK_DAY = /^第\s*([一二三四五六七八九十]{1,3}|\d{1,2})\s*[天日](?:目)?\s*(.*)$|^(\d{1,2})\s*日目\s*(.*)$/u;
const CJK_DIGITS = "一二三四五六七八九";
/** 三 → 3, 十二 → 12, 二十 → 20 */
export function cjkNumber(s: string): number {
  if (/^\d+$/.test(s)) return +s;
  const ten = s.indexOf("十");
  const digit = (c: string | undefined) => (c ? CJK_DIGITS.indexOf(c) + 1 : 0);
  return ten < 0 ? digit(s[0]) : (ten === 0 ? 1 : digit(s[0])) * 10 + digit(s[ten + 1]);
}

/** The word after a day's number, where the number is written as an ordinal: "1. Tag", "2e jour", "3er día". */
export const DAY_WORDS_AFTER: Record<string, string[]> = {
  German: ["tag"],
  French: ["jour"],
  Spanish: ["día", "dia"],
};

/**
 * Month names and short forms, January first. English ones are in parse.ts.
 * Left out on purpose: Spanish "ago" (also English "2 days ago").
 */
export const MONTH_WORDS: string[][] = [
  ["januari", "gennaio", "janvier", "janv", "enero", "ene", "januar", "जनवरी", "जानेवारी", "يناير"],
  ["februari", "febbraio", "février", "fevrier", "févr", "fév", "febrero", "februar", "फरवरी", "फेब्रुवारी", "फेब्रुअरी", "فبراير"],
  ["mac", "maret", "mars", "marzo", "märz", "maerz", "मार्च", "مارس"],
  ["avril", "avr", "aprile", "abril", "abr", "अप्रैल", "एप्रिल", "अप्रिल", "أبريل", "ابريل"],
  ["mei", "mai", "maggio", "mayo", "मई", "मे", "مايو"],
  ["juin", "giugno", "junio", "juni", "जून", "जुन", "يونيو"],
  ["julai", "juli", "juillet", "juil", "luglio", "julio", "जुलाई", "जुलै", "يوليو"],
  ["ogos", "ogo", "agustus", "agu", "août", "aout", "agosto", "अगस्त", "ऑगस्ट", "अगस्ट", "أغسطس", "اغسطس"],
  ["septembre", "settembre", "septiembre", "setiembre", "सितंबर", "सितम्बर", "सप्टेंबर", "सेप्टेम्बर", "سبتمبر"],
  ["oktober", "okt", "octobre", "ottobre", "octubre", "अक्टूबर", "ऑक्टोबर", "अक्टोबर", "أكتوبر", "اكتوبر"],
  ["novembre", "noviembre", "नवंबर", "नवम्बर", "नोव्हेंबर", "नोभेम्बर", "نوفمبر"],
  ["disember", "dis", "desember", "des", "décembre", "decembre", "déc", "dicembre", "diciembre", "dic", "dezember", "dez", "दिसंबर", "दिसम्बर", "डिसेंबर", "डिसेम्बर", "ديسمبر"],
];

/**
 * Words that say which part of the day a clock time is in, written before or after it:
 * "2.00 ptg", "9 pagi", "subah 9 baje", "शाम 5:30 बजे", "3 de la tarde", "9:00 ص".
 *  - am:    morning. 12 becomes midnight, the rest stay as written.
 *  - pm:    afternoon or evening. 1 to 11 move twelve hours on.
 *  - noon:  around midday. 12 and 1 to 4 are after noon; 10 and 11 stay in the morning.
 *  - night: 5 to 11 are in the evening, 12 is midnight, 1 to 4 are after midnight.
 */
export const DAYPART_WORDS: Record<"am" | "pm" | "noon" | "night", string[]> = {
  am: ["pagi", "subah", "subeh", "savere", "sakali", "bihana", "du matin", "matin", "de la mañana", "morgens", "vormittags", "सुबह", "सवेरे", "सकाळी", "बिहान", "صباحا", "صباحًا", "ص"],
  noon: ["tengah hari", "tengahari", "tgh", "siang", "dopahar", "dopeher", "dupari", "diunso", "mittags", "दोपहर", "दुपारी", "दिउँसो", "ظهرا", "ظهرًا"],
  pm: ["petang", "ptg", "sore", "shaam", "sandhyakali", "saanjh", "beluka", "de la tarde", "de l'après-midi", "après-midi", "du soir", "nachmittags", "abends", "शाम", "संध्याकाळी", "सायंकाळी", "साँझ", "बेलुका", "مساء", "مساءً", "م"],
  night: ["malam", "mlm", "raat", "ratri", "rati", "de la noche", "nachts", "रात", "रात्री", "राति", "ليلا", "ليلًا"],
};

/** Day-part words that are also English words ("11:00 Sore feet? Take the tram"): they count only with a dash or colon after them ("4 sore - Tiba"). */
export const DAYPART_NEEDS_DASH = ["sore"];

/** A word for exactly 12:00 or 00:00, alone or after a 12: "12 noon", "Tengah hari", "Midi", "Mitternacht". */
export const EXACT_WORDS: Record<"noon" | "midnight", string[]> = {
  noon: ["noon", "midday", "tengah hari", "tengahari", "midi", "mediodía", "mediodia", "mittag"],
  midnight: ["midnight", "tengah malam", "minuit", "medianoche", "mitternacht"],
};

/** A word in front of a clock time that only means "at": "Jam 17:00", "Pukul 8.30", "à 14h30", "um 9 Uhr". */
export const AT_WORDS = ["jam", "pukul", "pkl.", "pkl", "à", "um", "ab", "a las", "a la", "الساعة"];

/** As above, but the time is a rough one: the stop is marked as estimated. */
export const ABOUT_WORDS = ["sekitar", "lebih kurang", "kira-kira", "vers", "environ", "gegen", "ca.", "hacia las", "sobre las", "lagbhag", "लगभग", "حوالي"];

/**
 * A word after a clock time that only means "o'clock": "9 baje", "9 Uhr", "08.00 WIB", "9:00 h".
 * Not "hrs" or "hours": "6 hrs" is how long, not when.
 */
export const OCLOCK_WORDS = ["baje", "बजे", "vajta", "wajta", "वाजता", "uhr", "wib", "wita", "h"];

/**
 * A line that says when without a clock: "After Subuh - Inner ziarah", "Selepas Isyak - Taklimat",
 * "नाश्ते के बाद - मंदिर". The line is kept as a stop with no time and the words go in its note.
 * `starts`: the words the line begins with. `ends`: the words that close the "when" part.
 */
export const WHEN_WORDS: { starts: string[]; ends: string[] } = {
  starts: ["after", "before", "selepas", "lepas", "setelah", "sesudah", "sebelum", "après", "apres", "avant", "después de", "despues de", "antes de", "nach", "vor", "بعد", "قبل"],
  ends: ["ke baad", "ke bad", "se pehle", "se pahle", "के बाद", "से पहले", "नंतर", "पूर्वी", "पछि", "अघि"],
};

/** The word between two places in a day's route: "Namche to Tengboche", "Madinah ke Makkah". The last place is where the pin goes. */
export const TO_WORDS = ["to", "ke", "nach", "vers", "hacia"];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A regex group matching any of the words, longest first, with spaces loose. */
export function anyOf(words: string[]): string {
  return `(?:${[...new Set(words)]
    .sort((a, b) => b.length - a.length)
    .map((w) => esc(w).replace(/ /g, "\\s+"))
    .join("|")})`;
}

/** Nothing that continues a word may follow (letters, vowel signs, digits). Works in every script, unlike \b. */
export const WORD_END = "(?![\\p{L}\\p{M}\\p{N}])";

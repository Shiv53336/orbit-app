"use client";

import { useSyncExternalStore } from "react";
import { getPrefs, setPrefs, subscribePrefs } from "./storage";
import type { Day, Stop, Trip } from "./types";

/**
 * A plan imported in another language (Trip.planLanguage) keeps English copies of
 * day titles, stays, stop names and notes. Each person picks which one Plan shows;
 * the choice is per trip and per device, and the original stays the default.
 */

/** Native names for the languages an imported plan is likely to be in. */
const NATIVE: Record<string, string> = {
  marathi: "मराठी",
  hindi: "हिंदी",
  konkani: "कोंकणी",
  nepali: "नेपाली",
  sanskrit: "संस्कृतम्",
  gujarati: "ગુજરાતી",
  bengali: "বাংলা",
  punjabi: "ਪੰਜਾਬੀ",
  odia: "ଓଡ଼ିଆ",
  tamil: "தமிழ்",
  telugu: "తెలుగు",
  kannada: "ಕನ್ನಡ",
  malayalam: "മലയാളം",
  urdu: "اردو",
};

/** The other languages by their English names, for the phone to say in their own words */
const CODES: Record<string, string> = {
  afrikaans: "af", albanian: "sq", amharic: "am", arabic: "ar", armenian: "hy", assamese: "as", azerbaijani: "az", basque: "eu", belarusian: "be", bosnian: "bs", bulgarian: "bg", burmese: "my", catalan: "ca",
  chinese: "zh", "simplified chinese": "zh-Hans", "chinese (simplified)": "zh-Hans", "traditional chinese": "zh-Hant", "chinese (traditional)": "zh-Hant", cantonese: "yue", mandarin: "zh", croatian: "hr", czech: "cs", danish: "da", dutch: "nl", estonian: "et",
  filipino: "fil", tagalog: "fil", finnish: "fi", french: "fr", galician: "gl", georgian: "ka", german: "de", greek: "el", hebrew: "he", hungarian: "hu", icelandic: "is", indonesian: "id", irish: "ga", italian: "it", japanese: "ja", kazakh: "kk", khmer: "km",
  korean: "ko", lao: "lo", latvian: "lv", lithuanian: "lt", macedonian: "mk", malay: "ms", maltese: "mt", mongolian: "mn", norwegian: "no", pashto: "ps", persian: "fa", farsi: "fa", polish: "pl", portuguese: "pt", romanian: "ro", russian: "ru", serbian: "sr",
  sindhi: "sd", sinhala: "si", sinhalese: "si", slovak: "sk", slovenian: "sl", somali: "so", spanish: "es", swahili: "sw", swedish: "sv", thai: "th", tibetan: "bo", turkish: "tr", ukrainian: "uk", uzbek: "uz", vietnamese: "vi", welsh: "cy",
};

/** "Marathi" → "मराठी", "German" → "Deutsch"; anything the phone has no word for, as given. */
export function languageLabel(name: string): string {
  const key = name.trim().toLowerCase();
  if (NATIVE[key]) return NATIVE[key];
  const code = CODES[key];
  if (!code) return name;
  try {
    const own = new Intl.DisplayNames([code], { type: "language" }).of(code);
    return own && own !== code ? own.charAt(0).toLocaleUpperCase(code) + own.slice(1) : name;
  } catch {
    return name;
  }
}

export function stopPlace(s: Pick<Stop, "place" | "placeEn">, en: boolean): string {
  return en && s.placeEn ? s.placeEn : s.place;
}

/** A stop translated without a note (or whose note was edited since) shows its own note. */
export function stopNote(s: Pick<Stop, "note" | "noteEn" | "placeEn">, en: boolean): string {
  return en && s.placeEn ? s.noteEn || s.note : s.note;
}

/** The title a new day gets: nobody wrote it, so it is never shown as the day's name */
export const autoTitle = (day: number): string => `Day ${day} Highlights`;
/** The same, with what older versions of the app wrote ("Arrival & Kickoff"), and "Day 2", which a cleared name was saved as */
export const AUTO_TITLE = /^(?:Day \d+(?: Highlights)?|Arrival & Kickoff|Wrap-up & Departure)$/;

/** The day's own name, or "" while nobody has given it one */
export function dayTitle(d: Pick<Day, "title" | "titleEn">, en: boolean): string {
  const title = en && d.titleEn ? d.titleEn : d.title;
  return AUTO_TITLE.test(title) ? "" : title;
}

/** Longer than this, a day's name takes a third line on its card */
const CARD_NAME = 30;
/** A name that is not a route is cut here, after a whole word */
const CARD_WORDS = 44;

/**
 * A day's name as its card says it, in one or two lines: "Hosur to Anantapur" for "Hosur → Bhoga Nandeeshwara → Adiyogi
 * → Lepakshi → Anantapur". What stands in brackets goes first. The whole name is on the opened day.
 */
export function shortDayTitle(title: string): string {
  const whole = title.trim();
  if (whole.length <= CARD_NAME) return whole;
  const bare = whole.replace(/\s*[([][^)\]]*[)\]]/g, "").replace(/\s+/g, " ").trim() || whole;
  const stops = bare.split(/\s*(?:→|➔|➜|->|=>|–>)\s*/).filter(Boolean);
  if (stops.length > 1) {
    const [from, to] = [stops[0], stops[stops.length - 1]];
    return cut(from === to ? `${from} and back` : `${from} to ${to}`);
  }
  return cut(bare);
}
function cut(s: string): string {
  if (s.length <= CARD_WORDS) return s;
  const head = s.slice(0, CARD_WORDS + 1);
  const end = head.lastIndexOf(" ");
  return `${(end > CARD_WORDS / 2 ? head.slice(0, end) : s.slice(0, CARD_WORDS)).replace(/[\s,;:&–—-]+$/, "")}…`;
}

/**
 * Where a very long name may break when it has no room: "Thiruvanantha-puram" rather than a lone "m" on the next line.
 * A soft hyphen after a vowel, at least four letters from either end; nothing shows while the name fits.
 */
export function softBreaks(text: string): string {
  return text.replace(/[A-Za-z]{12,}/g, (w) => w.replace(/(?<=^.{3,}[aeiou])(?=[bcdfghjklmnpqrstvwxyz]{1,2}[aeiou].{2,}$)/gi, "\u00ad"));
}

export function dayStay(d: Pick<Day, "stay" | "stayEn">, en: boolean): string {
  return en && d.stayEn ? d.stayEn : (d.stay ?? "");
}

/** English copies that still match the edited text; whatever changed loses its copy, so English never shows stale words. */
export function keptEnglish(before: Pick<Stop, "place" | "note" | "placeEn" | "noteEn"> | null | undefined, place: string, note: string): Pick<Stop, "placeEn" | "noteEn"> {
  if (!before?.placeEn || place !== before.place) return {};
  return { placeEn: before.placeEn, ...(before.noteEn && note === before.note ? { noteEn: before.noteEn } : {}) };
}

/** Day after an edit of its title / stay, dropping English copies of whatever changed. */
export function editedDay(d: Day, title: string, stay: string | undefined): Day {
  const { titleEn, stayEn, ...rest } = d;
  return {
    ...rest,
    title,
    stay,
    ...(titleEn && title === d.title ? { titleEn } : {}),
    ...(stayEn && stay === d.stay ? { stayEn } : {}),
  };
}

/** Whether this person shows `trip`'s plan in English, and a setter. False for trips without an English copy. */
export function usePlanEnglish(trip: Pick<Trip, "id" | "planLanguage">): [boolean, (en: boolean) => void] {
  const en = useSyncExternalStore(
    subscribePrefs,
    () => !!getPrefs().planEnglish?.[trip.id],
    () => false,
  );
  const set = (v: boolean) => setPrefs({ planEnglish: { ...getPrefs().planEnglish, [trip.id]: v } });
  return [!!trip.planLanguage && en, set];
}

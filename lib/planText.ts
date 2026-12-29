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

/** "Marathi" → "मराठी"; anything else as given. */
export function languageLabel(name: string): string {
  return NATIVE[name.trim().toLowerCase()] ?? name;
}

export function stopPlace(s: Pick<Stop, "place" | "placeEn">, en: boolean): string {
  return en && s.placeEn ? s.placeEn : s.place;
}

/** A stop translated without a note (or whose note was edited since) shows its own note. */
export function stopNote(s: Pick<Stop, "note" | "noteEn" | "placeEn">, en: boolean): string {
  return en && s.placeEn ? s.noteEn || s.note : s.note;
}

/** The title a new day gets ("Day 4 Highlights"): nobody wrote it, so it is never shown as the day's name */
export const AUTO_TITLE = /^Day \d+ Highlights$/;

export function dayTitle(d: Pick<Day, "title" | "titleEn">, en: boolean): string {
  return en && d.titleEn ? d.titleEn : d.title;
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

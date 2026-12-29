import type { SharedDay, SharedStop } from "./shareLink";

/** The words of a view-only plan in the language its reader picked: its own, or the English names it carries beside them. */
export const sharedPlace = (s: Pick<SharedStop, "place" | "placeEn">, en: boolean): string => (en && s.placeEn) || s.place;

export const sharedDay = (d: SharedDay, en: boolean): { title: string; stay: string } => ({ title: (en && d.titleEn) || d.title, stay: (en && d.stayEn) || (d.stay ?? "") });

/**
 * Whether someone whose phone has these languages reads `plan` ("Hindi"). A plan in a language that is on none of them
 * opens in English: friends abroad get names they can read.
 */
export function readsLanguage(plan: string, languages: readonly string[]): boolean {
  const want = plan.trim().toLowerCase();
  return languages.some((tag) => {
    try {
      return new Intl.DisplayNames(["en"], { type: "language" }).of(tag.split("-")[0])?.toLowerCase() === want;
    } catch {
      return false;
    }
  });
}

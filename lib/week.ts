type WeekLocale = Intl.Locale & { getWeekInfo?: () => { firstDay?: number }; weekInfo?: { firstDay?: number } };

/**
 * The day a week starts on where this phone is from: 1 is Monday, 6 Saturday, 7 Sunday. Read from the phone's own
 * language and region (newer phones as a function, older ones as a property); Monday when the phone does not say.
 */
export function firstWeekday(language: string | undefined = typeof navigator === "undefined" ? undefined : navigator.language): number {
  if (!language) return 1;
  try {
    const l = new Intl.Locale(language) as WeekLocale;
    const n = (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay;
    return typeof n === "number" && n >= 1 && n <= 7 ? n : 1;
  } catch {
    return 1; // a language tag this phone doesn't know
  }
}

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The names over a calendar's columns, from the week's first day on */
export const weekdayNames = (first: number): string[] => NAMES.map((_, i) => NAMES[(first - 1 + i) % 7]);

/** How many empty cells stand before the 1st of a month (`month` from 0) */
export const cellsBefore = (year: number, month: number, first: number): number => (new Date(year, month, 1).getDay() - (first % 7) + 7) % 7;

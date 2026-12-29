/**
 * Safe wrappers: localStorage can be missing or throw (private mode, sandboxed
 * frames, quota). The app must keep working in memory when it does.
 */
const memory = new Map<string, string>();

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw != null) return JSON.parse(raw) as T;
  } catch {
    const raw = memory.get(key);
    if (raw != null) return JSON.parse(raw) as T;
  }
  return fallback;
}

export function writeJSON(key: string, value: unknown): boolean {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try {
    window.localStorage.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** "auto": as the phone is set, also when it changes while Orbit is open */
export type ThemeMode = "light" | "dark" | "auto";

export interface Prefs {
  theme: ThemeMode;
  /** When the Notifications sheet was last opened; newer activity shows the bell's dot */
  notifSeenAt?: number;
  /** Trips (by id) whose imported plan this person reads in English instead of the original language */
  planEnglish?: Record<string, boolean>;
  /** Trips (by id) where this person closed the "Invite your group" card on the Plan */
  inviteCardDismissed?: Record<string, boolean>;
  /** Phone alerts were turned off in Orbit on this phone (the phone itself still allows them) */
  alertsOff?: boolean;
  /** "Not now" on the notifications card */
  pushCardDismissed?: boolean;
  /** "Not now" on the notifications card: when it may show again, and how often it was said (lib/pushAsk.ts) */
  pushCardLater?: { until: number; times: number };
  /** "Keep" on the card that offers to remove the demo trips of older versions */
  keepDemoTrips?: boolean;
  /** Finished trips (by id) whose card on Home this person put away. Older versions also kept a step in between here. */
  wrapUp?: Record<string, string>;
  /** Trips (by id) where "You owe ..." in Notifications was put off: when it may show again (lib/owe.ts) */
  oweLater?: Record<string, number>;
  /** Distances in km or miles on this device; not set = what the phone's region uses (lib/units.ts) */
  distanceUnit?: "km" | "mi";
  /** 4:30 PM or 16:30 on this device; not set = as the phone is set (lib/clock.ts) */
  clock?: "12" | "24";
}

const PREFS_KEY = "orbit.v1.prefs";
const prefListeners = new Set<() => void>();

export function getPrefs(): Prefs {
  return { theme: "auto", ...readJSON<Partial<Prefs>>(PREFS_KEY, {}) };
}

const PHONE_DARK = "(prefers-color-scheme: dark)";
/** Sent when Orbit turns light or dark, so the phone's status icons can follow (components/ui/statusIcons.ts) */
export const THEME_CHANGED = "orbit:theme";

/** Whether Orbit is dark with this choice, on this phone, now */
export function isDark(mode: ThemeMode): boolean {
  if (mode !== "auto") return mode === "dark";
  return typeof window !== "undefined" && !!window.matchMedia?.(PHONE_DARK).matches;
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const was = root.classList.contains("dark");
  root.classList.toggle("dark", isDark(mode));
  if (was !== isDark(mode)) window.dispatchEvent(new Event(THEME_CHANGED));
}

/** Follows the phone while the choice is Auto. Returns how to stop. */
export function followPhoneTheme(): () => void {
  const query = typeof window === "undefined" ? null : window.matchMedia?.(PHONE_DARK);
  const apply = () => applyThemeMode(getPrefs().theme);
  apply();
  query?.addEventListener("change", apply);
  return () => query?.removeEventListener("change", apply);
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  // Only what was chosen is kept: the look stays "not picked yet" when something else is saved
  const saved = { ...readJSON<Partial<Prefs>>(PREFS_KEY, {}), ...patch };
  writeJSON(PREFS_KEY, saved);
  const next = { ...getPrefs(), ...saved };
  if (patch.theme) applyThemeMode(next.theme);
  prefListeners.forEach((l) => l());
  return next;
}

export function subscribePrefs(cb: () => void): () => void {
  prefListeners.add(cb);
  return () => {
    prefListeners.delete(cb);
  };
}

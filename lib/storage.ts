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

export type ThemeMode = "light" | "dark";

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
  /** Finished trips (by id): how far this person is with the card on Home */
  wrapUp?: Record<string, "video" | "closed">;
  /** Trips (by id) where "You owe ..." in Notifications was put off: when it may show again (lib/owe.ts) */
  oweLater?: Record<string, number>;
  /** Distances in km or miles on this device; not set = what the phone's region uses (lib/units.ts) */
  distanceUnit?: "km" | "mi";
}

const PREFS_KEY = "orbit.v1.prefs";
const prefListeners = new Set<() => void>();

export function getPrefs(): Prefs {
  return { theme: "light", ...readJSON<Partial<Prefs>>(PREFS_KEY, {}) };
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", mode === "dark");
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  const next = { ...getPrefs(), ...patch };
  writeJSON(PREFS_KEY, next);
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

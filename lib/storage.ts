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

export interface Prefs {
  compression: boolean;
}

const PREFS_KEY = "orbit.v1.prefs";

export function getPrefs(): Prefs {
  return { compression: true, ...readJSON<Partial<Prefs>>(PREFS_KEY, {}) };
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  const next = { ...getPrefs(), ...patch };
  writeJSON(PREFS_KEY, next);
  return next;
}

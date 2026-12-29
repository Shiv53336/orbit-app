import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
let phoneDark = false;
let told: (() => void) | null = null;
const classes = new Set<string>();

beforeEach(() => {
  store.clear();
  classes.clear();
  phoneDark = false;
  const win = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    matchMedia: () => ({ get matches() { return phoneDark; }, addEventListener: (_: string, f: () => void) => (told = f), removeEventListener: () => (told = null) }),
    dispatchEvent: () => true,
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("matchMedia", win.matchMedia);
  vi.stubGlobal("localStorage", win.localStorage);
  vi.stubGlobal("document", { documentElement: { classList: { contains: (c: string) => classes.has(c), toggle: (c: string, on: boolean) => void (on ? classes.add(c) : classes.delete(c)) } } });
});
afterEach(() => vi.unstubAllGlobals());

const dark = () => classes.has("dark");

describe("light, dark or as the phone is", () => {
  it("PRO-12: follows the phone until something is picked, also while Orbit is open", async () => {
    const { followPhoneTheme, getPrefs, setPrefs } = await import("./storage");
    phoneDark = true;
    const stop = followPhoneTheme();
    expect([getPrefs().theme, dark()]).toEqual(["auto", true]);
    phoneDark = false;
    told!();
    expect(dark()).toBe(false);
    setPrefs({ theme: "dark" });
    expect(dark()).toBe(true);
    told!();
    expect(dark()).toBe(true);
    setPrefs({ theme: "auto" });
    expect(dark()).toBe(false);
    stop();
    expect(told).toBeNull();
  });
  it("a look picked in an earlier version stays, and saving something else doesn't pick one", async () => {
    const { getPrefs, setPrefs } = await import("./storage");
    setPrefs({ distanceUnit: "mi" });
    expect(store.get("orbit.v1.prefs")).not.toContain("theme");
    store.set("orbit.v1.prefs", JSON.stringify({ theme: "light" }));
    phoneDark = true;
    expect(getPrefs().theme).toBe("light");
  });
  it("the script that runs before the page paints decides the same", async () => {
    const { THEME_SCRIPT } = await import("./themeScript");
    const { isDark } = await import("./storage");
    for (const theme of ["light", "dark", "auto", undefined] as const)
      for (const phone of [true, false]) {
        phoneDark = phone;
        store.set("orbit.v1.prefs", JSON.stringify(theme ? { theme } : {}));
        new Function(THEME_SCRIPT)();
        expect(dark(), `${theme} on a ${phone ? "dark" : "light"} phone`).toBe(isDark(theme ?? "auto"));
      }
    store.set("orbit.v1.prefs", "{broken");
    phoneDark = true;
    new Function(THEME_SCRIPT)();
    expect(dark()).toBe(true);
  });
});

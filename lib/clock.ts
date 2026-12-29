"use client";

import { useSyncExternalStore } from "react";
import { dateStyle, setClock24 } from "./dates";
import { phoneClock24 } from "./native";
import { getPrefs, readJSON, subscribePrefs, writeJSON } from "./storage";

/**
 * The 12 or 24 hour clock: what this person chose in Orbit, else what their phone is set to ("Use 24-hour format" in
 * Android's settings), else what their language uses. Android tells a WebView only the language, so the setting comes
 * from the app's own Android part (GalleryPlugin.java) and is remembered for the next start.
 */
const KEY = "orbit.v1.phoneClock";
const listeners = new Set<() => void>();

/** What the phone itself is set to, as last seen */
export const phoneIs24 = (): boolean => readJSON<boolean | null>(KEY, null) ?? dateStyle().h24;
const now = (): boolean => {
  const own = getPrefs().clock;
  return own ? own === "24" : phoneIs24();
};

function apply() {
  setClock24(now());
  listeners.forEach((l) => l());
}

/** At start, and each time Orbit comes back to the front: the setting may have been changed meanwhile */
export function followClock(): () => void {
  apply();
  const read = () => {
    if (document.visibilityState !== "visible") return;
    void phoneClock24().then((h24) => {
      if (h24 === null || h24 === readJSON<boolean | null>(KEY, null)) return;
      writeJSON(KEY, h24);
      apply();
    });
  };
  read();
  const stop = subscribePrefs(apply);
  document.addEventListener("visibilitychange", read);
  return () => {
    stop();
    document.removeEventListener("visibilitychange", read);
  };
}

/** Whether times are shown as 16:30. The app's screens are drawn again when it changes (OrbitApp). */
export function useClock24(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    now,
    () => false,
  );
}

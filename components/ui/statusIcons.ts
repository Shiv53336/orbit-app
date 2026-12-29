"use client";

import { useEffect } from "react";
import { setStatusIcons } from "@/lib/native";
import { THEME_CHANGED } from "@/lib/storage";

/**
 * Status-bar icons on the trip screens (edge to edge on Android): white over the photo header and its navy
 * bar, and over full-screen dark viewers; otherwise dark on the light page, white on the dark theme.
 */
const isDarkTheme = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
let page: "photo" | "page" | null = null;
const overlays: ("light" | "dark")[] = [];
function applyIcons() {
  setStatusIcons(overlays[overlays.length - 1] ?? (page === "photo" || isDarkTheme() ? "light" : "dark"));
}
// Orbit turned light or dark: by hand, or with the phone
if (typeof window !== "undefined") window.addEventListener(THEME_CHANGED, applyIcons);
/** The trip page's own header: "photo" (hero) or "page" (the light bar) */
export function setPageIcons(kind: "photo" | "page") {
  page = kind;
  applyIcons();
}
/** Leaving the trip: back to the app's default icons */
export function resetTripStatusIcons() {
  page = null;
  overlays.length = 0;
  applyIcons();
}
/** A full-screen viewer over the trip: its own icons while it's open, the page's again after */
export function useOverlayStatusIcons(icons: "light" | "dark") {
  useEffect(() => {
    overlays.push(icons);
    applyIcons();
    return () => {
      const i = overlays.lastIndexOf(icons);
      if (i >= 0) overlays.splice(i, 1);
      applyIcons();
    };
  }, [icons]);
}

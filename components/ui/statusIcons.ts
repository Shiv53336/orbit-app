"use client";

import { useEffect } from "react";
import { setStatusIcons } from "@/lib/native";
import { THEME_CHANGED } from "@/lib/storage";

/**
 * Status-bar icons on the trip screens (edge to edge on Android): white over the photo header and its navy
 * bar, and over full-screen dark viewers; otherwise dark on the light page, white on the dark theme.
 */
const isDarkTheme = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
let page: PageIcons | null = null;
/** The page's own header: "photo" (a dark picture), "sky" (a light one, in both themes) or "page" (the page's own colour) */
export type PageIcons = "photo" | "sky" | "page";
/** "page": a full screen in the page's own colour, so dark icons on the light theme and white on the dark one */
export type OverlayIcons = "light" | "dark" | "page";
const overlays: OverlayIcons[] = [];
export function iconsFor(top: OverlayIcons | null, darkTheme: boolean): "light" | "dark" {
  return top && top !== "page" ? top : darkTheme ? "light" : "dark";
}
function applyIcons() {
  setStatusIcons(iconsFor(overlays[overlays.length - 1] ?? (page === "photo" ? "light" : page === "sky" ? "dark" : page), isDarkTheme()));
}
// Orbit turned light or dark: by hand, or with the phone
if (typeof window !== "undefined") window.addEventListener(THEME_CHANGED, applyIcons);
/** The trip page and Home: which header is under the clock */
export function setPageIcons(kind: PageIcons) {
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
export function useOverlayStatusIcons(icons: OverlayIcons) {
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

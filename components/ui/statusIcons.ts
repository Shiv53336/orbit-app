"use client";

import { useEffect } from "react";
import { setStatusIcons } from "@/lib/native";

/**
 * Status-bar icons on the trip screens (edge to edge on Android): white over the photo header and its navy
 * bar, and over full-screen dark viewers; otherwise dark on the light page, white on the dark theme.
 */
const isDarkTheme = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
let pageIcons: "light" | "dark" | null = null;
/** "page": a full screen in the page's own colour, so dark icons on the light theme and white on the dark one */
export type OverlayIcons = "light" | "dark" | "page";
const overlays: OverlayIcons[] = [];
export function iconsFor(top: OverlayIcons | null, darkTheme: boolean): "light" | "dark" {
  return top && top !== "page" ? top : darkTheme ? "light" : "dark";
}
function applyIcons() {
  setStatusIcons(iconsFor(overlays[overlays.length - 1] ?? pageIcons, isDarkTheme()));
}
/** The trip page's own header: "photo" (hero) or "page" (the light bar) */
export function setPageIcons(kind: "photo" | "page") {
  pageIcons = kind === "photo" ? "light" : isDarkTheme() ? "light" : "dark";
  applyIcons();
}
/** Leaving the trip: back to the app's default icons */
export function resetTripStatusIcons() {
  pageIcons = null;
  overlays.length = 0;
  setStatusIcons(isDarkTheme() ? "light" : "dark");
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

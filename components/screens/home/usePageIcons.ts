"use client";

import { useEffect } from "react";
import { setStatusIcons } from "@/lib/native";

const pageIcons = () => (document.documentElement.classList.contains("dark") ? "light" : "dark");

/**
 * The phone's own clock and battery icons on Home: white while the picture (or the navy bar of Notifications) is
 * under them, the theme's own once the page has scrolled up there, and on leaving. `again`: something was over
 * the screen and may have changed them (a sheet, the theme switch); they are set once more when it closes.
 */
export function usePageIcons(onPicture: boolean, again: unknown) {
  useEffect(() => {
    setStatusIcons(onPicture ? "light" : pageIcons());
  }, [onPicture, again]);
  useEffect(() => () => setStatusIcons(pageIcons()), []);
}

"use client";

import { useSyncExternalStore } from "react";

/**
 * Widths are asked in rem (px / 16), the way the stylesheet's own breakpoints are written, so this and
 * the `md:` / `lg:` classes always switch at the same moment, whatever the browser's text size.
 */
const query = (px: number) => `(min-width: ${px / 16}rem)`;

/** Whether the window is at least `px` wide right now (no React needed: event handlers use this) */
export function isMinWidth(px: number): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.(query(px)).matches;
}

/** The same, kept up to date as the window is resized. false while the page is prerendered. */
export function useMinWidth(px: number): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia?.(query(px));
      if (!mq) return () => {};
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => isMinWidth(px),
    () => false,
  );
}

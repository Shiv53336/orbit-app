"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { measured } from "@/lib/fit";

/**
 * Sets the figures in a box as large as they fit, all of them the same size: everything marked [data-fit] is measured
 * in the space it stands in, and the box's --k is what the largest one has to shrink by. Measured, not worked out from
 * the number of characters: with the phone's text size turned up, that sum came out too large and the end was cut off.
 */
export function useFit<T extends HTMLElement>(...deps: unknown[]): RefObject<T | null> {
  const box = useRef<T>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () =>
      measured(el, () => {
        const parts = [...el.querySelectorAll<HTMLElement>("[data-fit]")];
        el.style.setProperty("--k", "1");
        const k = Math.min(1, ...parts.map((p) => (p.parentElement!.clientWidth && p.scrollWidth > p.parentElement!.clientWidth ? (p.parentElement!.clientWidth / p.scrollWidth) * 0.98 : 1)));
        el.style.setProperty("--k", k.toFixed(3));
      });
    fit();
    void document.fonts?.ready.then(fit);
    // A weight of the font that is used here for the first time comes later than that, and is wider
    document.fonts?.addEventListener?.("loadingdone", fit);
    const done = () => document.fonts?.removeEventListener?.("loadingdone", fit);
    if (typeof ResizeObserver === "undefined") return done;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w) return;
      w = el.clientWidth;
      fit();
    });
    ro.observe(el);
    return () => {
      done();
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return box;
}

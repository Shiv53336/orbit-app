"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { cn } from "../ui/cn";

/**
 * The bar over a picture, clear at first. It is solid as soon as the first words on the picture reach it, or they would
 * lie under Back and Add; and it says the page's name once the heading (`head`) itself has gone up under it.
 */
export function useBar(head: RefObject<HTMLElement | null>): { bar: RefObject<HTMLDivElement | null>; cls: string } {
  const bar = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const el = head.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // Its height includes the status bar
    const opts = { root: el.closest("[data-paper-scroll], main"), rootMargin: `-${Math.round(bar.current?.offsetHeight || 60)}px 0px 0px 0px` };
    const name = new IntersectionObserver(([e]) => setGone(!e.isIntersecting), opts);
    name.observe(el);
    const first = el.closest(".pp-hero-text")?.firstElementChild ?? el;
    const words = new IntersectionObserver(([e]) => setOver(e.boundingClientRect.top < (e.rootBounds?.top ?? 0) - 1), { ...opts, threshold: [0, 0.5, 1] });
    words.observe(first);
    return () => {
      name.disconnect();
      words.disconnect();
    };
  }, [head]);
  return { bar, cls: cn("pp-bar", over && "pp-bar-over", gone && "pp-bar-on") };
}

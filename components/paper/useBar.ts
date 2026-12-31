"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { cn } from "../ui/cn";

/** By here the heading of a trip's tab has gone up under the bar; the page itself is measured a moment later */
const PAST_WORDS = 200;

/**
 * The bar over a picture, clear at first. It is solid as soon as the first words on the picture reach it, or they would
 * lie under Back and Add; and it says the page's name once the heading (`head`) itself has gone up under it.
 * `from`: how far down the page opens. Past the picture it is navy at once, not clear first.
 */
export function useBar(head: RefObject<HTMLElement | null>, from = 0): { bar: RefObject<HTMLDivElement | null>; cls: string } {
  const bar = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(from > PAST_WORDS);
  const [gone, setGone] = useState(from > PAST_WORDS);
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

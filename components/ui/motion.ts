"use client";

/**
 * Small motion helpers with no dependencies: a spring as a CSS easing (for transitions and the
 * Web Animations API), a physics spring that keeps a finger's speed, and FLIP for lists that
 * gain or lose rows. Everything checks prefers-reduced-motion and then jumps (or only fades).
 */
import { useLayoutEffect, useRef, type RefObject } from "react";

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

const springCache = new Map<string, { easing: string; duration: number }>();

/**
 * A damped spring (stiffness k, damping c, mass 1) sampled into a CSS linear() easing, with the
 * time it takes to settle. Older WebViews without linear() get an overshooting cubic-bezier.
 */
export function springEasing(k = 320, c = 24): { easing: string; duration: number } {
  const id = `${k}/${c}`;
  const hit = springCache.get(id);
  if (hit) return hit;
  let x = 0;
  let v = 0;
  let t = 0;
  let i = 0;
  const dt = 1 / 240;
  const pts: number[] = [0];
  while (t < 2) {
    const a = -k * (x - 1) - c * v;
    v += a * dt;
    x += v * dt;
    t += dt;
    i++;
    if (i % 6 === 0) pts.push(Math.round(x * 1000) / 1000);
    if (t > 0.25 && Math.abs(x - 1) < 0.0015 && Math.abs(v) < 0.02) break;
  }
  pts.push(1);
  const linear = typeof CSS !== "undefined" && CSS.supports?.("animation-timing-function", "linear(0, 1)");
  const out = linear ? { easing: `linear(${pts.join(",")})`, duration: Math.round(t * 1000) } : { easing: "cubic-bezier(0.3, 1.4, 0.5, 1)", duration: 650 };
  springCache.set(id, out);
  return out;
}

/**
 * Moves a value to `to` on a physics spring, starting at the speed `v0` (units per second), so a
 * flick carries on naturally. Calls `on` each frame; returns a function that stops it.
 */
export function springTo(from: number, to: number, v0: number, on: (x: number) => void, done?: () => void, k = 380, c = 32): () => void {
  if (reducedMotion()) {
    on(to);
    done?.();
    return () => {};
  }
  let x = from;
  let v = v0;
  let last = performance.now();
  let id = 0;
  const step = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    for (let s = 0; s < 4; s++) {
      const a = -k * (x - to) - c * v;
      v += (a * dt) / 4;
      x += (v * dt) / 4;
    }
    if (Math.abs(x - to) < 0.4 && Math.abs(v) < 4) {
      on(to);
      done?.();
      return;
    }
    on(x);
    id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}

function layoutTop(el: HTMLElement): number {
  let y = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
  return y;
}

/**
 * FLIP for a list: children of `box` marked data-flip="<key>" that moved slide from where they were
 * to where they are on a spring; ones that are new drop in. `scope` changing (another filter,
 * another currency) re-measures without animating, so only real additions and removals move.
 */
export function useFlip(box: RefObject<HTMLElement | null>, deps: unknown[], scope = "") {
  const tops = useRef<Map<string, number> | null>(null);
  const lastScope = useRef(scope);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // Layout positions (offsetTop), so rows still rising in or scrolled out of view measure true
    const base = layoutTop(el);
    const items = Array.from(el.querySelectorAll<HTMLElement>("[data-flip]"));
    const now = new Map<string, number>();
    for (const it of items) now.set(it.dataset.flip!, layoutTop(it) - base);
    const before = tops.current;
    const sameScope = lastScope.current === scope;
    tops.current = now;
    lastScope.current = scope;
    if (!before || !sameScope) return;
    const reduce = reducedMotion();
    const s = springEasing();
    for (const it of items) {
      const key = it.dataset.flip!;
      const was = before.get(key);
      if (was === undefined) {
        // A new row: it drops into its place (only a fade with reduced motion), instead of the list's own rise-in
        it.style.animation = "none";
        it.animate(
          reduce ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(-14px) scale(0.96)" }, { opacity: 1, transform: "none" }],
          { duration: reduce ? 180 : s.duration, easing: reduce ? "ease-out" : s.easing },
        );
      } else if (!reduce) {
        const dy = was - now.get(key)!;
        if (Math.abs(dy) > 0.5) it.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: s.duration, easing: s.easing });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

"use client";

/**
 * One tap, one payment. When a button is tapped the screen changes at once, and the second tap of a double tap
 * lands on whatever stands there now: the next person's "Mark paid", or "Mark paid" itself after a tap that only
 * meant to skip the printing. For a moment after such a change, taps that still belong to the one before it are
 * dropped: those at the same place, those from a key held down, and those in `zone` (the pay buttons that have
 * only just appeared). Anything else on the screen works at once.
 */
interface Hold {
  until: number;
  spot: { x: number; y: number } | null;
  zone?: string;
}

/** How far apart the two taps of one double tap can land */
const NEAR = 56;
/** A finger that goes on tapping keeps the hold for this long after each tap */
const BURST = 350;

let hold: Hold | null = null;
let down = { x: 0, y: 0, at: -1e9 };

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, at: performance.now() }), { capture: true, passive: true });
  window.addEventListener(
    "click",
    (e) => {
      if (!hold) return;
      const now = performance.now();
      // A press counts from when the finger went down, not from when it was lifted
      const began = e.detail ? Math.min(now, down.at) : now;
      if (began > hold.until) {
        hold = null;
        return;
      }
      const near = !!hold.spot && Math.hypot(e.clientX - hold.spot.x, e.clientY - hold.spot.y) <= NEAR;
      const inZone = !!hold.zone && e.target instanceof Element && !!e.target.closest(hold.zone);
      if (e.detail && !near && !inZone) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      hold.until = Math.max(hold.until, now + BURST);
    },
    true,
  );
}

/** Starts a hold of `ms`, around the last tap if there was one just now. */
export function holdTaps(ms = 900, zone?: string): void {
  const now = performance.now();
  hold = { until: now + ms, spot: now - down.at < 1500 ? { x: down.x, y: down.y } : null, zone };
}

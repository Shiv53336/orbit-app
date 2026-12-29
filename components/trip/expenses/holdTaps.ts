"use client";

/**
 * One tap, one payment. When a button is tapped the screen changes at once, and the second tap of a double tap
 * lands on whatever stands there now: the next person's "Mark paid", or "Mark paid" itself after a tap that only
 * meant to skip the printing. For a moment after such a change, taps that still belong to the one before it are
 * dropped: those at the same place, those from a key held down, and those in `zone` (the pay buttons that have
 * only just appeared). Anything else on the screen works at once.
 *
 * The buttons that record or start a payment ([data-money]) are stricter: waitForQuiet.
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

/** A payment button works once nobody has tapped anything for this long */
const QUIET = 1200;
/** A finger that moved further than this was scrolling, not tapping */
const STILL = 12;

interface Wait {
  /** The last tap, or the change on the screen if that was later */
  last: number;
  /** Only the place of the last tap is closed: the rest of the screen did not change */
  spotOnly: boolean;
  /** Buttons to close too, where they can't carry the mark */
  also?: string;
}
let wait: Wait | null = null;
/** Where the tap before this one was */
let spot = { x: -1e9, y: -1e9 };

/**
 * Closes the payment buttons until nothing has been tapped for a full QUIET. Called whenever one of them comes up,
 * or starts to mean another person: a finger that is still tapping, however slowly, never records a payment, and
 * the first tap after a look at the bill works at once. While they wait the buttons are greyed out (money.css).
 */
export function waitForQuiet({ spotOnly = false, also }: { spotOnly?: boolean; also?: string } = {}): void {
  const now = performance.now();
  if (spotOnly && wait) return;
  if (spotOnly && now - down.at > QUIET) return;
  wait = { last: now, spotOnly, also };
  showWait();
}

let timer = 0;
/** Marks the page while its payment buttons don't take a tap: all of them, or only the one under the last tap. */
function showWait(): void {
  if (typeof document === "undefined") return;
  clearTimeout(timer);
  const root = document.documentElement;
  const left = wait ? QUIET - (performance.now() - wait.last) : 0;
  root.toggleAttribute("data-money-wait", left > 0 && !wait!.spotOnly);
  for (const b of document.querySelectorAll("[data-money-held]")) b.removeAttribute("data-money-held");
  if (left <= 0) return;
  if (wait!.spotOnly) document.elementFromPoint(down.x, down.y)?.closest("[data-money]")?.setAttribute("data-money-held", "");
  timer = window.setTimeout(showWait, Math.min(left + 5, wait!.spotOnly ? 120 : left + 5));
}

/** Counts this tap (or key), and says whether it comes too soon for the button it is on. */
function tooSoon(e: MouseEvent, now: number): boolean {
  if (!wait) return false;
  if (!e.detail && now - wait.last >= QUIET) {
    // A key, or a screen reader's own click: there was no finger to look at when it went down
    wait = null;
    return false;
  }
  wait.last = now;
  const at = e.target instanceof Element ? e.target : null;
  if (!at?.closest(wait.also ? `[data-money], ${wait.also}` : "[data-money]")) return false;
  return !wait.spotOnly || (!!e.detail && Math.hypot(e.clientX - spot.x, e.clientY - spot.y) <= NEAR);
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "pointerdown",
    (e) => {
      const now = performance.now();
      if (wait && now - wait.last >= QUIET) wait = null;
      spot = { x: down.x, y: down.y };
      down = { x: e.clientX, y: e.clientY, at: now };
    },
    { capture: true, passive: true },
  );
  // Every tap starts the wait again, wherever it lands. A scroll through a long bill does not.
  window.addEventListener(
    "pointerup",
    (e) => {
      if (wait && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= STILL) {
        wait.last = performance.now();
        showWait();
      }
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    "click",
    (e) => {
      const now = performance.now();
      if (tooSoon(e, now)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (!hold) return;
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

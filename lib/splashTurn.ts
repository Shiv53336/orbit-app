/**
 * The Orbit mark turns in the middle of the screen while the app starts (Splash in components/OrbitApp.tsx), and on the
 * first launch the welcome's painted world takes it over (lib/littleWorld.ts). It is drawn by the page first and on a
 * canvas after, so how far round it was is handed on here, and the mark goes on turning from there.
 */

/** One turn of the starting mark, in ms, and its ring's radius in px */
export const TURN_MS = 1200;
export const SPLASH_RING = 54.24;

let left: { degrees: number; at: number } | null = null;

/** The starting mark goes: it had been turning for `turning` ms. `at` is the page's own clock. */
export function leaveSplash(turning: number, at: number) {
  left = { degrees: (turning / TURN_MS) * 360, at };
}

/** How far round the mark is at `now`, had it kept turning, from 0 to 360 */
export function splashTurn(now: number): number {
  if (!left) return 60;
  return (((left.degrees + ((now - left.at) / TURN_MS) * 360) % 360) + 360) % 360;
}

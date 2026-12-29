import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * What the phone's Back button does on a screen that is not an address of its own: the welcome questions, "Waiting
 * for the organiser". Such a screen says so here; without it Back would take the address underneath, Home, and
 * close the app (lib/native.ts asks here first, after any open sheet).
 */
const steps: { run: () => boolean }[] = [];

/** `back` returns true when it went somewhere, false when there was nothing to go back to. */
export function useBack(back: () => boolean) {
  const latest = useRef(back);
  useLayoutEffect(() => {
    latest.current = back;
  });
  useEffect(() => {
    const step = { run: () => latest.current() };
    steps.push(step);
    return () => void steps.splice(steps.indexOf(step), 1);
  }, []);
}

/** One press of Back: true when a screen took it. */
export const runBack = (): boolean => steps.length > 0 && steps[steps.length - 1].run();

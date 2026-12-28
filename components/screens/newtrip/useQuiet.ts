"use client";

import { useRef, type MouseEvent } from "react";

/**
 * After a tap has changed what is on the screen, the second tap of a double tap would land on whatever stands there
 * now: "Next: dates" twice skipped a step. `hush` starts a short moment in which taps do nothing; put `onClickCapture`
 * around everything it is for.
 */
export function useQuiet(): { hush: (ms?: number) => void; onClickCapture: (e: MouseEvent) => void } {
  const until = useRef(0);
  return {
    hush: (ms = 350) => (until.current = performance.now() + ms),
    onClickCapture: (e) => {
      if (performance.now() >= until.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

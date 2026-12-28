"use client";

import { useRef, type MouseEvent } from "react";

/** The big button at the foot of a page: Next, Create, "Add 5 stops" */
const MAIN = ":is(.pp-dock, .ah-dock) .pp-btn-navy";
/** How long that button waits after the page has changed */
const WAIT = 1000;

/**
 * After a tap has changed what is on the screen, the second tap of a double tap would land on whatever stands there
 * now: "Next: dates" twice skipped a step. Put `onClickCapture` around everything this is for, then
 *  - `hush` starts a short moment in which no tap does anything;
 *  - `settle` is for another step in the same place. The main button is in the same spot with other words, and some
 *    people double tap slowly, so on top of the short moment that button alone waits a full second. A tap on it
 *    meanwhile starts the second again. A tap on anything else ends the wait: the step has been seen.
 */
export function useQuiet(): { hush: (ms?: number) => void; settle: () => void; onClickCapture: (e: MouseEvent) => void } {
  const until = useRef(0);
  // Opening the page is a change too: "New trip" on Home stands where "Next" does
  const main = useRef(performance.now() + WAIT);
  return {
    hush: (ms = 350) => (until.current = performance.now() + ms),
    settle: () => {
      until.current = performance.now() + 350;
      main.current = performance.now() + WAIT;
    },
    onClickCapture: (e) => {
      const now = performance.now();
      const onMain = now < main.current && !!(e.target as Element).closest?.(MAIN);
      if (onMain) main.current = now + WAIT;
      else if (now >= until.current) main.current = 0;
      if (!onMain && now >= until.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

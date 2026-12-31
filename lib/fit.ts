/**
 * Text that is sized by measuring it (components/ui/useFit) is set large, read, and set to what fits. With less motion
 * on, every style change in Orbit still takes a hundredth of a millisecond (globals.css), so a second measuring read
 * the size of before: small enough, it seemed, and the shrinking was taken off. While it is measured, a box changes
 * at once ([data-measure] in globals.css).
 */
export interface Measured {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  readonly offsetWidth: number;
}

export function measured(el: Measured, fit: () => void): void {
  el.setAttribute("data-measure", "");
  try {
    fit();
    // Read once more, so the new size is in place before changes take time again
    void el.offsetWidth;
  } finally {
    el.removeAttribute("data-measure");
  }
}

/**
 * What an amount asks of a width it shares with another one: more for a longer amount, but always enough for the words
 * over a short one ("You're owed" on a small phone), and no more once it is long enough to be set smaller anyway.
 */
export const roomFor = (amount: string): number => Math.min(13, Math.max(9, amount.length));

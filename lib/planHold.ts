/** The Plan under a finger: when a swipe marks a stop done, and how the list stays still as one is. */

/**
 * What a swipe to the right does when it ends. `x`: how far the stop was slid, `w`: how wide it is, `speed` in px a second.
 * Past a third of the way it is done, or sooner with a flick, but only when the person let go: a touch the phone broke
 * off (a call, a notification pulled down) changes nothing.
 */
export const swipeEnds = (x: number, w: number, speed: number, letGo: boolean): "done" | "back" => (letGo && (x > w * 0.33 || (x > w * 0.15 && speed > 900)) ? "done" : "back");

/**
 * How far to scroll so that a stop just marked done stays where it was tapped, whatever became taller or shorter above
 * it. `was` and `is`: its place on the screen before and after. 0 when it wasn't in view: there is nothing to hold.
 */
export const holdBy = (was: number, is: number, view: { top: number; bottom: number }): number => (was < view.top || was > view.bottom ? 0 : is - was);

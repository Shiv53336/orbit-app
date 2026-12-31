/**
 * Where the Plan's page stands after a switch between Days, Map and Notes. They share one page with the picture and the
 * ticket above them, and `pinned` is how far that page is scrolled when the switch itself reaches the bar at the top.
 */

/** What to remember of a view that is left: how far into it the page was, or null when it wasn't past its own top */
export const placeIn = (top: number, pinned: number): number | null => (top > pinned + 1 ? top - pinned : null);

/**
 * How far to scroll with the next view, or null to leave the page where it is. Its remembered place first; without one,
 * from inside a long view the next starts at its own top, right under the switch, which so stays where it was tapped.
 */
export function landing(top: number, pinned: number, place: number | null): number | null {
  if (place !== null) return pinned + place;
  return top > pinned ? pinned : null;
}

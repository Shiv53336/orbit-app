/** Long lists are drawn from the top as far as somebody has scrolled, and a bit further (components/trip/useMore.tsx). */

/** How many rows to start with when the page opens `scrolled` px down, so it can go straight to where it was. `row`: the least height a row can have */
export const rowsFor = (scrolled: number, first: number, row: number): number => first + Math.ceil(Math.max(0, scrolled) / row);

/** How many of each group's rows are among the first `upTo` of the whole list. A group with none is not on the page yet */
export function rowsIn(sizes: readonly number[], upTo: number): number[] {
  let left = upTo;
  return sizes.map((n) => {
    const here = Math.max(0, Math.min(n, left));
    left -= here;
    return here;
  });
}

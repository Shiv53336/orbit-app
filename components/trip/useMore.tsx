"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { rowsFor } from "@/lib/moreRows";
import { useNear } from "./photos/LazyPhoto";

/**
 * A long list, drawn a part at a time: the first rows, and as many again each time their end comes near the screen.
 * Give `more` a place right after the last row.
 *
 *   scope     another view of the list starts from its top again
 *   scrolled  how far down the page opens, and `row`, the least height of a row: enough of them are there at once
 *   show      a row that has to be on the page whatever is scrolled to, by its place in the list (-1: none)
 */
export function useMore(total: number, first: number, { scope = "", scrolled = 0, row, show = -1 }: { scope?: string; scrolled?: number; row: number; show?: number }): { upTo: number; more: ReactNode } {
  const [at, setAt] = useState(() => ({ scope, upTo: rowsFor(scrolled, first, row) }));
  let upTo = at.scope === scope ? at.upTo : first;
  if (show >= upTo) upTo = show + first;
  if (upTo !== at.upTo || scope !== at.scope) setAt({ scope, upTo });
  return { upTo, more: upTo < total ? <ListEnd key={upTo} onNear={() => setAt({ scope, upTo: upTo + first })} /> : null };
}

function ListEnd({ onNear }: { onNear: () => void }) {
  const at = useRef<HTMLSpanElement>(null);
  const near = useNear(at);
  const run = useRef(onNear);
  run.current = onNear;
  useEffect(() => {
    if (near) run.current();
  }, [near]);
  return <span ref={at} aria-hidden className="block h-px" />;
}

"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/**
 * One group of the to-do list: its name, how much is done, and a tap folds it. `startFolded` counts once, when the
 * group first shows: a list finished earlier is out of the way, and ticking the last item now doesn't pull it from
 * under the finger.
 */
export function GroupCard({ title, done, total, startFolded = false, children }: { title: string; done: number; total: number; startFolded?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!startFolded);
  const all = total > 0 && done === total;
  return (
    <section aria-label={title} className="pp-card td-box">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="td-bh">
          <b>{title}</b>
          <span className={cn(all && "td-ok")}>{all ? "All done" : `${done} of ${total}`}</span>
          <Icon name="chevronRight" className="w-5 h-5" strokeWidth={1.9} />
        </button>
      </h2>
      {open && children}
    </section>
  );
}

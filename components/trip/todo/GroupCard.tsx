"use client";

import { useEffect, useState, type ReactNode } from "react";
import { groupCount } from "@/lib/todo";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/**
 * One group of the to-do list: its name, how much of what it lists is done, and a tap folds it. `startFolded` counts once, when the
 * group first shows: a list finished earlier is out of the way, and ticking the last item now doesn't pull it from
 * under the finger. `unfold` changes each time something is added here from the sheet: a folded group opens, so the
 * new line is seen.
 */
export function GroupCard({ title, done, total, startFolded = false, unfold = 0, above, children }: { title: string; done: number; total: number; /** Its urgent tasks, see groupCount */ above?: number; startFolded?: boolean; unfold?: number; children: ReactNode }) {
  const [open, setOpen] = useState(!startFolded);
  useEffect(() => {
    if (unfold) setOpen(true);
  }, [unfold]);
  const { text, all } = groupCount(done, total, above);
  return (
    <section aria-label={title} className="pp-card td-box">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="td-bh">
          <b>{title}</b>
          <span className={cn(all && "td-ok")}>{text}</span>
          <Icon name="chevronRight" className="w-5 h-5" strokeWidth={1.9} />
        </button>
      </h2>
      {open && children}
    </section>
  );
}

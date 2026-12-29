"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Img } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/** The small pieces of the To-do and Vault sheets: rows, choices and switches. Their looks are in todo.css. */

/** The picture beside a booking: Orbit's drawing of its stop or of what it is, else the sign of its kind. */
export function Pic({ art, icon = "check" }: { art: string | null; icon?: IconName }) {
  return (
    <span className="td-pic" aria-hidden>
      {art ? <Img sources={[art]} eager /> : <Icon name={icon} className="w-6 h-6" strokeWidth={1.8} />}
    </span>
  );
}

export function SheetLine({ icon, label, sub, red, onClick }: { icon: IconName; label: ReactNode; sub?: ReactNode; red?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("td-o", red && "td-o-red")}>
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      <span>
        {label}
        {sub && <small>{sub}</small>}
      </span>
    </button>
  );
}

export function SwitchLine({ label, red, checked, onChange }: { label: ReactNode; /** For Urgent; every other switch is green when it is on */ red?: boolean; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={cn("td-sw", red && "td-sw-red")}>
      <span>{label}</span>
      <i aria-hidden />
    </button>
  );
}

/** One of a few, as buttons side by side. The chosen one is navy. */
export function Choice<T extends string>({ label, options, value, onChange, two }: { label: string; options: { key: T; label: ReactNode }[]; value: T | null; onChange: (v: T) => void; two?: boolean }) {
  return (
    <div role="group" aria-label={label} className={cn("td-lc", two && "td-lc-2")}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={o.key === value} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** How long a row stays where it was tapped, before it goes to its new place */
const STAY_MS = 2500;

/**
 * A list whose order changes with a tap ("Booked" goes to the end) keeps its order for a moment, so a second tap on the
 * same spot still lands on the same row. `hold` is called with each tap.
 */
export function useSteady<T extends { id: string }>(list: T[]): [T[], () => void] {
  const [held, setHeld] = useState<string[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const shown = useMemo(() => {
    if (!held) return list;
    const at = new Map(held.map((id, i) => [id, i]));
    return [...list].sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity) || 0);
  }, [list, held]);
  const ids = useRef<string[]>([]);
  ids.current = shown.map((x) => x.id);
  const hold = useCallback(() => {
    setHeld((h) => h ?? ids.current);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHeld(null), STAY_MS);
  }, []);
  return [shown, hold];
}

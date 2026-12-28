"use client";

import type { ReactNode } from "react";
import { Img } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/** The small pieces of the To-do and Vault sheets: rows, choices and switches. Their looks are in todo.css. */

/** The picture beside a booking: Orbit's drawing of its stop or of what it is, else the sign of its kind. */
export function Pic({ art, icon }: { art: string | null; icon: IconName }) {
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

export function SwitchLine({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="td-sw">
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

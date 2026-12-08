"use client";

import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { cn } from "./cn";

/**
 * On/off for a setting: 44 × 28 px, role="switch". Give it `label` (spoken) or point
 * `labelledBy` at the visible text of its row.
 */
export function Switch({ checked, onChange, label, labelledBy, describedBy, disabled, className }: { checked: boolean; onChange: (on: boolean) => void; label?: string; labelledBy?: string; describedBy?: string; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative w-11 h-7 rounded-full shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orbit-600 disabled:opacity-45 disabled:pointer-events-none before:absolute before:-inset-2 before:content-['']",
        checked ? "bg-orbit-600" : "bg-control",
        className,
      )}
    >
      <span className={cn("absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow-sm transition-transform", checked && "translate-x-4")} aria-hidden />
    </button>
  );
}

/** A setting row: title, optional description, and a Switch; the text is the switch's name. */
export function SwitchRow({ id, title, description, checked, onChange, disabled }: { id: string; title: ReactNode; description?: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <span id={`${id}-title`} className="block t-label font-bold text-ink">
          {title}
        </span>
        {description != null && (
          <span id={`${id}-desc`} className="block t-caption text-muted mt-0.5 leading-snug">
            {description}
          </span>
        )}
      </span>
      <Switch checked={checked} onChange={onChange} labelledBy={`${id}-title`} describedBy={description != null ? `${id}-desc` : undefined} disabled={disabled} />
    </div>
  );
}

/** A 24 px box with a 44 px tap area around it. A real checkbox underneath, so forms and screen readers work. */
export function Checkbox({ checked, onChange, label, labelledBy, disabled, className }: { checked: boolean; onChange: (on: boolean) => void; label?: string; labelledBy?: string; disabled?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex w-11 h-11 -m-2.5 items-center justify-center shrink-0", disabled && "opacity-45", className)}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
        aria-labelledby={labelledBy}
        className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default m-0"
      />
      <span
        className={cn(
          "w-6 h-6 rounded-[7px] flex items-center justify-center transition pointer-events-none peer-focus-visible:ring-2 peer-focus-visible:ring-orbit-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-card",
          checked ? "bg-orbit-600 text-white" : "border-2 border-control bg-card",
        )}
        aria-hidden
      >
        {checked && <Icon name="check" className="w-4 h-4" strokeWidth={3} />}
      </span>
    </span>
  );
}

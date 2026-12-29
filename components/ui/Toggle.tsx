"use client";

import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { cn } from "./cn";

/**
 * On/off for a setting: 50 × 30 px and green when on, as in the approved pages, role="switch". Every setting has this one. Give it `label` (spoken) or point
 * `labelledBy` at the visible text of its row.
 */
export function Switch({ id, checked, onChange, label, labelledBy, describedBy, disabled, className }: { id?: string; checked: boolean; onChange: (on: boolean) => void; label?: string; labelledBy?: string; describedBy?: string; disabled?: boolean; className?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "pp-sw focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orbit-600 disabled:opacity-45 disabled:pointer-events-none before:absolute before:-inset-2 before:content-['']",
        className,
      )}
    />
  );
}

/** A setting row: title, optional description, and a Switch; the text is the switch's name, and a tap on it works too. */
export function SwitchRow({ id, title, description, checked, onChange, disabled }: { id: string; title: ReactNode; description?: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    // The words are the button's label, so a tap anywhere on the row is a tap on the switch
    <label htmlFor={`${id}-switch`} className={cn("flex items-center justify-between gap-3 min-h-11", disabled && "cursor-default")}>
      <span className="min-w-0">
        <span id={`${id}-title`} className="block t-label font-semibold text-ink">
          {title}
        </span>
        {description != null && (
          <span id={`${id}-desc`} className="block t-label text-muted mt-0.5">
            {description}
          </span>
        )}
      </span>
      <Switch id={`${id}-switch`} checked={checked} onChange={onChange} labelledBy={`${id}-title`} describedBy={description != null ? `${id}-desc` : undefined} disabled={disabled} />
    </label>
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
          "w-6 h-6 rounded-lg flex items-center justify-center transition pointer-events-none peer-focus-visible:ring-2 peer-focus-visible:ring-orbit-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-card",
          checked ? "bg-orbit-600 text-white" : "border-2 border-control bg-card",
        )}
        aria-hidden
      >
        {checked && <Icon name="check" className="w-4 h-4" strokeWidth={3} />}
      </span>
    </span>
  );
}

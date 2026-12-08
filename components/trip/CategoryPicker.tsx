"use client";

import { useState } from "react";
import { VAULT_CATEGORY_DESC, VAULT_STYLE, vaultCategoryLabel } from "@/lib/theme";
import { VAULT_CATEGORIES, type VaultCategory } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";

/** Vault category as a tappable row + its own sheet, in place of a native <select>. */
export function VaultCategoryField({ id, value, onChange }: { id?: string; value: VaultCategory; onChange: (c: VaultCategory) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        className="w-full min-h-11 px-3 py-2.5 rounded-xl bg-well border border-control hover:border-orbit-400 t-body font-semibold text-ink flex items-center justify-between gap-1.5 transition text-left"
      >
        <span className="truncate">{vaultCategoryLabel(value)}</span>
        <Icon name="chevronDown" className="w-4 h-4 text-muted shrink-0" />
      </button>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Choose a category">
          <div className="space-y-1.5 pb-1">
            {VAULT_CATEGORIES.map((c) => {
              const active = c === value;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onChange(c);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition",
                    active ? "bg-orbit-50/80 border-orbit-500" : "bg-well border-line hover:border-orbit-300",
                  )}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon name={VAULT_STYLE[c].icon} className="w-5 h-5 shrink-0 text-muted" strokeWidth={1.9} />
                    <span className="min-w-0">
                      <span className="block t-caption font-bold text-ink">{vaultCategoryLabel(c)}</span>
                      <span className="block t-caption text-muted truncate">{VAULT_CATEGORY_DESC[c]}</span>
                    </span>
                  </span>
                  <span className={cn("w-5 h-5 rounded-full flex items-center justify-center shrink-0", active ? "bg-orbit-600 text-white" : "border-2 border-line")} aria-hidden>
                    {active && <Icon name="check" className="w-3 h-3" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </Sheet>
      )}
    </>
  );
}

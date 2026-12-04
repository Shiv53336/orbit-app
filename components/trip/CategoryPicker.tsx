"use client";

import { useState } from "react";
import { VAULT_CATEGORY_DESC, VAULT_STYLE } from "@/lib/theme";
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
        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-indigo-400 text-sm font-semibold text-slate-800 flex items-center justify-between gap-1.5 transition text-left"
      >
        <span className="truncate">{value}</span>
        <Icon name="chevronDown" className="w-4 h-4 text-slate-400 shrink-0" />
      </button>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Select Category">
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
                    active ? "bg-indigo-50/80 border-indigo-500" : "bg-slate-50 border-slate-200/80 hover:border-indigo-300",
                  )}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="text-lg shrink-0" aria-hidden>
                      {VAULT_STYLE[c].emoji}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-extrabold text-slate-900">{c}</span>
                      <span className="block text-[11px] text-slate-500 truncate">{VAULT_CATEGORY_DESC[c]}</span>
                    </span>
                  </span>
                  <span className={cn("w-5 h-5 rounded-full flex items-center justify-center shrink-0", active ? "bg-indigo-600 text-white" : "border-2 border-slate-300")} aria-hidden>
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

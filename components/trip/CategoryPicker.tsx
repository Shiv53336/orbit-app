"use client";

import { useId, useState } from "react";
import { BOOKING_DESC, VAULT_CATEGORY_DESC, VAULT_STYLE, vaultCategoryLabel } from "@/lib/theme";
import { VAULT_CATEGORIES, type VaultCategory } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import "./plan.css";

/** Vault category as a tappable row + its own sheet, in place of a native <select>. `booking`: only the kinds that are booked, in a booker's words. */
export function VaultCategoryField({ id, value, onChange, booking }: { id?: string; value: VaultCategory; onChange: (c: VaultCategory) => void; booking?: boolean }) {
  const [open, setOpen] = useState(false);
  const says = useId();
  return (
    <>
      <button
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        aria-describedby={says}
        aria-haspopup="dialog"
        className="pl-wf flex items-center justify-between gap-2 text-left"
      >
        <span id={says} className="truncate">
          {vaultCategoryLabel(value)}
        </span>
        <Icon name="chevronDown" className="w-5 h-5 text-muted shrink-0" strokeWidth={1.9} />
      </button>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title={<span className="pl-sht">{booking ? "Kind of booking" : "Choose a category"}</span>}>
          <div className="pb-1">
            {VAULT_CATEGORIES.filter((c) => !booking || c === value || c in BOOKING_DESC).map((c) => {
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
                  className="pl-o"
                >
                  <Icon name={VAULT_STYLE[c].icon} strokeWidth={1.9} />
                  <span>
                    {vaultCategoryLabel(c)}
                    <small>{(booking && BOOKING_DESC[c]) || VAULT_CATEGORY_DESC[c]}</small>
                  </span>
                  <span className={cn("pl-tick", active && "pl-tick-on")} aria-hidden>
                    {active && <Icon name="check" strokeWidth={3} />}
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

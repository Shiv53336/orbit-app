import type { ExpenseCategory } from "@/lib/types";

/**
 * Category icon tiles in the mockup's colours (CATS in the mockup), on theme tokens so dark mode
 * follows: fuel and tickets gold, stay and car navy, food green, misc red.
 */
export const CAT_TINT: Record<ExpenseCategory, string> = {
  "Fuel & FASTag": "bg-gold-50 text-gold-800",
  Stay: "bg-orbit-50 text-orbit-600",
  Food: "bg-success-tint text-success",
  Tickets: "bg-gold-50 text-gold-800",
  "Car/Parking": "bg-orbit-100 text-orbit-600",
  Misc: "bg-danger-tint text-danger",
};

/** The sheet's small uppercase field labels (.lbl) */
export const fieldLabel = "block t-label font-extrabold uppercase tracking-[0.06em] text-muted mt-3.5 mb-2 mx-0.5";

/** A white card with the warm edge (.card) */
export const listCard = "bg-card rounded-[20px] border border-line shadow-xs";

/** A section title over a card (.slab h4) */
export const slab = "flex items-baseline justify-between gap-2 mx-1 mb-2";

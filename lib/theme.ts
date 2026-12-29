import type { IconName } from "@/components/ui/Icon";
import type { BadgeColor, ChipTone, ExpenseCategory, MemberColor, VaultCategory } from "./types";

// Full class strings live here so Tailwind can see them at build time.
//
// The palettes in this file are identity colours that people pick or that tell things apart
// (members, trip badges, expense categories, document bands). Status colours never come from
// here: they use the tokens in globals.css (success, danger, live).

/** White letters stand on these, small ones too: each is dark enough for them (4.5 to 1, lib/theme.test.ts) */
export const MEMBER_COLOR_CLASS: Record<MemberColor, string> = {
  indigo: "bg-orbit-600 text-white",
  violet: "bg-violet-600 text-white",
  sky: "bg-sky-700 text-white",
  rose: "bg-rose-600 text-white",
  amber: "bg-amber-700 text-white",
  emerald: "bg-emerald-700 text-white",
  pink: "bg-pink-600 text-white",
  // Stored name kept for older trips; the colour is no longer teal
  teal: "bg-orange-700 text-white",
};

/** The same colours where there are no classes: the trip video, painted on a canvas */
export const MEMBER_HEX: Record<MemberColor, string> = {
  indigo: "#1F3A68",
  violet: "#7F22FE",
  sky: "#0069A8",
  rose: "#EC003F",
  amber: "#BB4D00",
  emerald: "#007A55",
  pink: "#E60076",
  teal: "#CA3500",
};

export const CATEGORY_STYLE: Record<ExpenseCategory, { icon: IconName; bar: string; soft: string }> = {
  "Fuel & FASTag": { icon: "fuel", bar: "bg-amber-500", soft: "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  Stay: { icon: "bed", bar: "bg-violet-600", soft: "bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300" },
  Food: { icon: "utensils", bar: "bg-emerald-500", soft: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  Tickets: { icon: "ticket", bar: "bg-orange-600", soft: "bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300" },
  "Car/Parking": { icon: "parking", bar: "bg-sky-500", soft: "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  Travel: { icon: "bus", bar: "bg-indigo-500", soft: "bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300" },
  Shopping: { icon: "bag", bar: "bg-pink-500", soft: "bg-pink-50 dark:bg-pink-500/15 text-pink-700 dark:text-pink-300" },
  Misc: { icon: "bag", bar: "bg-rose-500", soft: "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300" },
};

/**
 * What a category is called on screen. The stored values stay as they were ("Fuel & FASTag",
 * "Tickets & Darshan"), so trips saved by older builds and the closed-test app keep working;
 * only the wording people see is worldwide.
 */
const EXPENSE_CATEGORY_LABEL: Partial<Record<ExpenseCategory, string>> = { "Fuel & FASTag": "Fuel & tolls" };
const VAULT_CATEGORY_LABEL: Partial<Record<VaultCategory, string>> = { "Tickets & Darshan": "Tickets & passes" };

export function expenseCategoryLabel(c: ExpenseCategory): string {
  return EXPENSE_CATEGORY_LABEL[c] ?? c;
}

export function vaultCategoryLabel(c: VaultCategory): string {
  return VAULT_CATEGORY_LABEL[c] ?? c;
}

/**
 * Day colours on the route map, day chips and day badges. Every one passes 4.5:1 with white
 * text, and neighbouring days differ in hue and lightness (design rules board, card 03).
 */
export const DAY_COLORS = ["#C9480A", "#0B7285", "#364FC7", "#C2255C", "#A15C00", "#237032", "#862E9C", "#7D5E52", "#343A40", "#1864AB", "#087F5B", "#B02A37"];

/** The same days on the dark theme: lighter, so they stand out on navy and hold dark figures (MAP-91) */
export const DAY_COLORS_DARK = ["#F59E6B", "#5CC8DB", "#8FA5FF", "#F27DA8", "#E0A84A", "#6FCB80", "#D08BE0", "#C9A89B", "#B4BCC8", "#6DB1F0", "#4FCBA6", "#F08A93"];

export function dayColor(day: number, dark = false): string {
  const list = dark ? DAY_COLORS_DARK : DAY_COLORS;
  return list[(day - 1) % list.length];
}

export const CHIP_CLASS: Record<ChipTone, string> = {
  indigo: "bg-orbit-50 text-orbit-700",
  amber: "bg-orange-50 dark:bg-orange-500/15 text-orange-800 dark:text-orange-300",
  rose: "bg-danger-tint text-danger",
  emerald: "bg-success-tint text-success",
  slate: "bg-well text-muted",
};

/** Picks a chip colour from what the tag says (⏰ timings amber, 🏨 stays green…). */
export function chipToneFor(text: string): ChipTone {
  const t = text.toLowerCase();
  if (/⏰|close|exit|gate|cutoff|slot|before|< ?\d|reach|early/.test(t)) return "amber";
  if (/🏨|stay|check-?in|hotel|camp|🏁|home|food|🍽/.test(t)) return "emerald";
  if (/👔|dress|📵|phone|no |strict/.test(t)) return "rose";
  if (/🎟|₹|ticket|pass|darshan|entry|🚗|start/.test(t)) return "indigo";
  return "slate";
}

/** tile: the badge itself • dot: colour swatch • pick/ring: the selected icon and swatch in the editor */
export const BADGE_COLOR_CLASS: Record<BadgeColor, { tile: string; dot: string; pick: string; ring: string }> = {
  amber: { tile: "bg-amber-100 text-amber-700", dot: "bg-amber-500", pick: "bg-amber-100 border-amber-500 text-amber-600", ring: "ring-amber-500" },
  indigo: { tile: "bg-indigo-100 text-indigo-700", dot: "bg-indigo-600", pick: "bg-indigo-100 border-indigo-500 text-indigo-600", ring: "ring-indigo-600" },
  emerald: { tile: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500", pick: "bg-emerald-100 border-emerald-500 text-emerald-600", ring: "ring-emerald-500" },
  rose: { tile: "bg-rose-100 text-rose-700", dot: "bg-rose-500", pick: "bg-rose-100 border-rose-500 text-rose-600", ring: "ring-rose-500" },
  sky: { tile: "bg-sky-100 text-sky-700", dot: "bg-sky-500", pick: "bg-sky-100 border-sky-500 text-sky-600", ring: "ring-sky-500" },
  violet: { tile: "bg-violet-100 text-violet-700", dot: "bg-violet-600", pick: "bg-violet-100 border-violet-500 text-violet-600", ring: "ring-violet-600" },
};

export const VAULT_STYLE: Record<VaultCategory, { icon: IconName; band: string }> = {
  "Tickets & Darshan": { icon: "ticket", band: "bg-orbit-600" },
  "Hotels & Stays": { icon: "bed", band: "bg-emerald-700" },
  "Car & Road": { icon: "car", band: "bg-sky-700" },
  "Itinerary & Plans": { icon: "map", band: "bg-orange-700" },
  "Personal IDs": { icon: "idCard", band: "bg-stone-700" },
  Other: { icon: "tag", band: "bg-slate-700" },
};

/** One-liners under each category in the category picker */
export const VAULT_CATEGORY_DESC: Record<VaultCategory, string> = {
  "Tickets & Darshan": "Flights, trains, ferries & entry passes",
  "Hotels & Stays": "Room vouchers & check-in confirmations",
  "Car & Road": "Registration, insurance & toll papers",
  "Itinerary & Plans": "Travel-agent PDFs & day-wise plans",
  "Personal IDs": "Passport, driving licence & other IDs",
  Other: "Activities, tours, reservations & anything else",
};

/** The kinds a booking can be, in the words of someone who books: an ID card or a plan is not booked */
export const BOOKING_DESC: Partial<Record<VaultCategory, string>> = {
  "Hotels & Stays": "Hotels, homestays, apartments and camps",
  "Tickets & Darshan": "Trains, flights, ferries, entry and shows",
  "Car & Road": "Cabs, drivers, rentals and parking",
  Other: "Tours, guides, restaurants and insurance",
};

/** Rule chips arrive as text with an emoji in front ("🎟️ ₹300 Ticket"): show the common ones as line icons. */
const CHIP_ICONS: [RegExp, IconName][] = [
  [/^(?:🎟\uFE0F?|🎫)\s*/u, "ticket"],
  [/^👔\s*/u, "shirt"],
  [/^📵\s*/u, "phoneOff"],
  [/^(?:🏨|🛌)\s*/u, "bed"],
  [/^(?:⏰|⏱\uFE0F?)\s*/u, "clock"],
  [/^(?:🚗|🚕|🚙|🚖)\s*/u, "car"],
  [/^✈\uFE0F?\s*/u, "plane"],
  [/^(?:🚆|🚂|🚄|🚅|🚇|🚊)\s*/u, "train"],
  [/^(?:🚌|🚍)\s*/u, "bus"],
  [/^(?:🚤|⛵|⛴\uFE0F?|🛥\uFE0F?|🚢)\s*/u, "boat"],
  [/^(?:🥾|🚶)\s*/u, "walk"],
  [/^☕\s*/u, "coffee"],
  [/^🏁\s*/u, "flag"],
  [/^(?:🌅|🌄)\s*/u, "sun"],
  [/^📍\s*/u, "pin"],
  [/^🍽\uFE0F?\s*/u, "utensils"],
];

export function chipParts(text: string): { icon: IconName | null; label: string } {
  for (const [re, icon] of CHIP_ICONS) {
    const m = text.match(re);
    if (m) return { icon, label: text.slice(m[0].length) };
  }
  return { icon: null, label: text };
}

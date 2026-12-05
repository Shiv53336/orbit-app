import type { IconName } from "@/components/ui/Icon";
import type { BadgeColor, ChipTone, ExpenseCategory, IdeaCategory, MemberColor, PollCategory, TripTheme, VaultCategory } from "./types";

// Full class strings live here so Tailwind can see them at build time.

export const MEMBER_COLOR_CLASS: Record<MemberColor, string> = {
  indigo: "bg-orbit-600 text-white",
  violet: "bg-violetacc-600 text-white",
  sky: "bg-sky-600 text-white",
  rose: "bg-rose-600 text-white",
  amber: "bg-amber-600 text-white",
  emerald: "bg-emerald-600 text-white",
  pink: "bg-pink-600 text-white",
  teal: "bg-teal-600 text-white",
};

export const TRIP_THEME: Record<TripTheme, { label: string; gradient: string; badge: string; swatch: string }> = {
  orbit: {
    label: "Sage",
    gradient: "from-teal-700 to-teal-900",
    badge: "bg-teal-50 text-teal-800 border-teal-200",
    swatch: "bg-linear-to-br from-teal-700 to-teal-900",
  },
  sunset: {
    label: "Sunset",
    gradient: "from-amber-500 to-orange-600",
    badge: "bg-amber-50 text-amber-800 border-amber-200",
    swatch: "bg-linear-to-br from-amber-500 to-orange-600",
  },
  forest: {
    label: "Forest",
    gradient: "from-emerald-500 to-teal-600",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    swatch: "bg-linear-to-br from-emerald-500 to-teal-600",
  },
  ocean: {
    label: "Ocean",
    gradient: "from-sky-500 to-indigo-600",
    badge: "bg-sky-50 text-sky-700 border-sky-200",
    swatch: "bg-linear-to-br from-sky-500 to-indigo-600",
  },
  blossom: {
    label: "Blossom",
    gradient: "from-rose-500 to-pink-600",
    badge: "bg-rose-50 text-rose-700 border-rose-200",
    swatch: "bg-linear-to-br from-rose-500 to-pink-600",
  },
};

export const CATEGORY_STYLE: Record<ExpenseCategory, { icon: IconName; bar: string; soft: string }> = {
  "Fuel & FASTag": { icon: "fuel", bar: "bg-amber-500", soft: "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  Stay: { icon: "bed", bar: "bg-teal-600", soft: "bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300" },
  Food: { icon: "utensils", bar: "bg-emerald-500", soft: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  Tickets: { icon: "ticket", bar: "bg-orange-600", soft: "bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300" },
  "Car/Parking": { icon: "parking", bar: "bg-sky-500", soft: "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  Misc: { icon: "bag", bar: "bg-rose-500", soft: "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300" },
};

/**
 * Day colours on the route map, day chips and day badges. Every one passes 4.5:1 with white
 * text, and neighbouring days differ in hue and lightness (design rules board, card 03).
 */
export const DAY_COLORS = ["#C9480A", "#0B7285", "#364FC7", "#C2255C", "#A15C00", "#237032", "#862E9C", "#7D5E52", "#343A40", "#1864AB", "#087F5B", "#B02A37"];

export function dayColor(day: number): string {
  return DAY_COLORS[(day - 1) % DAY_COLORS.length];
}

export const CHIP_CLASS: Record<ChipTone, string> = {
  indigo: "bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300",
  amber: "bg-orange-50 dark:bg-orange-500/15 text-orange-800 dark:text-orange-300",
  rose: "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300",
  emerald: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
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
  "Tickets & Darshan": { icon: "ticket", band: "bg-teal-700" },
  "Hotels & Stays": { icon: "bed", band: "bg-emerald-700" },
  "Car & Road": { icon: "car", band: "bg-sky-700" },
  "Itinerary & Plans": { icon: "map", band: "bg-orange-700" },
  "Personal IDs": { icon: "idCard", band: "bg-stone-700" },
};

/** Poll category chips (Polls tab) */
export const POLL_CATEGORY_STYLE: Record<PollCategory, { icon: IconName; chip: string }> = {
  Stay: { icon: "bed", chip: "bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300" },
  Food: { icon: "utensils", chip: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  Timing: { icon: "clock", chip: "bg-orange-50 dark:bg-orange-500/15 text-orange-800 dark:text-orange-300" },
  Activity: { icon: "compass", chip: "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  Other: { icon: "tag", chip: "bg-well text-muted" },
};

/** Wishlist category chips (Polls tab → Ideas) */
export const IDEA_CATEGORY_STYLE: Record<IdeaCategory, { icon: IconName; hint: string }> = {
  Stay: { icon: "bed", hint: "Hotels, homestays" },
  Food: { icon: "utensils", hint: "Eateries, cafés" },
  Sightseeing: { icon: "camera", hint: "Views, temples, beaches" },
  Stop: { icon: "coffee", hint: "Chai, fuel, quick halts" },
};

/** One-liners under each category in the category picker */
export const VAULT_CATEGORY_DESC: Record<VaultCategory, string> = {
  "Tickets & Darshan": "Temple passes, ferries, flights & trains",
  "Hotels & Stays": "Room vouchers & check-in confirmations",
  "Car & Road": "RC, insurance, PUC & FASTag papers",
  "Itinerary & Plans": "Travel-agent PDFs & day-wise plans",
  "Personal IDs": "Driving licence, Aadhaar & private IDs",
};

/** Rule chips arrive as text with an emoji in front ("🎟️ ₹300 Ticket"): show the common ones as line icons. */
const CHIP_ICONS: [RegExp, IconName][] = [
  [/^(?:🎟\uFE0F?|🎫)\s*/u, "ticket"],
  [/^👔\s*/u, "shirt"],
  [/^📵\s*/u, "phoneOff"],
  [/^(?:🏨|🛌)\s*/u, "bed"],
  [/^(?:⏰|⏱\uFE0F?)\s*/u, "clock"],
  [/^🚗\s*/u, "car"],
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

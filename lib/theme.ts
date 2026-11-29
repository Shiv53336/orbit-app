import type { ExpenseCategory, MemberColor, TripTheme } from "./types";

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
    label: "Orbit",
    gradient: "from-orbit-600 to-violetacc-600",
    badge: "bg-orbit-50 text-orbit-700 border-orbit-200",
    swatch: "bg-linear-to-br from-orbit-600 to-violetacc-600",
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

export const CATEGORY_STYLE: Record<ExpenseCategory, { emoji: string; bar: string }> = {
  Food: { emoji: "🍽️", bar: "bg-amber-500" },
  Stay: { emoji: "🏨", bar: "bg-violetacc-500" },
  Transport: { emoji: "🚙", bar: "bg-sky-500" },
  Activities: { emoji: "🎟️", bar: "bg-emerald-500" },
  Shopping: { emoji: "🛍️", bar: "bg-rose-500" },
  Other: { emoji: "🧾", bar: "bg-slate-400" },
};

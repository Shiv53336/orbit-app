// Shared form styles. Inputs are 16px on phones so iOS Safari doesn't zoom on focus.
export const labelCls = "block t-label text-muted mb-1";
export const inputCls =
  "w-full px-3.5 py-2.5 rounded-xl bg-warmbg border border-control text-base md:text-sm text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600 focus:ring-2 focus:ring-orbit-500/20 transition";
export const selectCls =
  "w-full px-3 py-2.5 rounded-xl bg-warmbg border border-control text-base md:text-sm text-ink focus:outline-none focus:border-orbit-600 focus:ring-2 focus:ring-orbit-500/20";
export const primaryBtn =
  "w-full py-3.5 rounded-2xl bg-orbit-600 hover:bg-orbit-700 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-sm shadow-md shadow-orbit-600/20 transition";
export const gradientBtn =
  "w-full py-3.5 rounded-2xl bg-linear-to-r from-orbit-600 to-orbit-800 hover:from-orbit-700 hover:to-orbit-900 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-sm shadow-md shadow-orbit-600/25 transition";
export const dangerBtn =
  "w-full py-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-semibold text-xs border border-rose-200 dark:border-rose-500/30 transition";

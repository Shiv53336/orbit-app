"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "dangerSoft";
export type ButtonSize = "sm" | "md" | "lg";

/**
 * Orbit's buttons, in one place. Navy is for actions, gold for live actions (Navigate),
 * red only for deleting. A filled button that can't be pressed yet is beige (`waiting`), the others fade to 45 %.
 */
const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-orbit-600 hover:bg-primary-hover text-white shadow-sm shadow-orbit-600/20",
  accent: "bg-gold-400 hover:bg-gold-500 text-ongold",
  secondary: "bg-card hover:bg-well border border-control text-ink",
  ghost: "bg-transparent hover:bg-well text-orbit-700",
  danger: "bg-danger-solid hover:bg-danger-solid/90 text-white",
  dangerSoft: "bg-danger-tint hover:bg-danger-line/50 border border-danger-line text-danger",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "min-h-10 px-3.5 rounded-xl t-label",
  md: "min-h-11 px-4 rounded-xl t-label",
  lg: "min-h-[52px] px-5 rounded-2xl t-body",
};

export const DISABLED = "disabled:opacity-45 disabled:pointer-events-none";
const FILLED = new Set<ButtonVariant>(["primary", "accent", "danger"]);

/** The class string, for links and labels that should look like a button. */
export function buttonCls({ variant = "primary", size = "md", full = false, className }: { variant?: ButtonVariant; size?: ButtonSize; full?: boolean; className?: string } = {}): string {
  return cn("inline-flex items-center justify-center gap-2 font-semibold text-center transition active:scale-[0.98] select-none", FILLED.has(variant) ? "waiting" : DISABLED, VARIANT[variant], SIZE[size], full && "w-full", className);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  icon?: IconName;
  /** Shows a spinner and blocks taps */
  loading?: boolean;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = "primary", size = "md", full, icon, loading, className, children, type = "button", disabled, ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonCls({ variant, size, full, className })} {...rest}>
      {loading ? (
        <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden />
      ) : (
        icon && <Icon name={icon} className="w-[18px] h-[18px] shrink-0" strokeWidth={2.4} />
      )}
      {children}
    </button>
  );
});

export type IconButtonTone = "surface" | "well" | "onDark" | "onImage" | "plain";

const TONE: Record<IconButtonTone, string> = {
  surface: "bg-card hover:bg-well border border-line text-ink",
  well: "bg-well hover:bg-line text-ink",
  onDark: "bg-white/15 hover:bg-white/25 text-white",
  onImage: "bg-obsidian/55 hover:bg-obsidian/75 backdrop-blur-md text-white",
  plain: "text-muted hover:text-ink hover:bg-well",
};

/** A round 44 px icon button. `label` is what screen readers say. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { icon: IconName; label: string; tone?: IconButtonTone; iconClassName?: string }>(function IconButton(
  { icon, label, tone = "surface", className, iconClassName, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} aria-label={label} title={label} className={cn("w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition active:scale-95", DISABLED, TONE[tone], className)} {...rest}>
      <Icon name={icon} className={cn("w-5 h-5", iconClassName)} strokeWidth={2.2} />
    </button>
  );
});

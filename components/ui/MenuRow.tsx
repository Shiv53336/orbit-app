"use client";

import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { cn } from "./cn";

/** A card of menu rows, as in the trip menu. */
export function MenuCard({ children }: { children: ReactNode }) {
  return <div className="bg-warmbg rounded-2xl border border-line divide-y divide-line overflow-hidden">{children}</div>;
}

export function MenuIcon({ icon, tone = "navy" }: { icon: IconName; tone?: "navy" | "gold" }) {
  return (
    <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", tone === "gold" ? "bg-gold-50 text-gold-800" : "bg-card border border-line text-orbit-600")}>
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
    </span>
  );
}

export function MenuRow({
  icon,
  label,
  sub,
  tag,
  tone = "navy",
  badge,
  onClick,
}: {
  icon: IconName;
  label: string;
  sub: string;
  tag?: string;
  tone?: "navy" | "gold";
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="w-full min-h-16 px-3.5 py-3 flex items-center gap-3 text-left hover:bg-well transition">
      <MenuIcon icon={icon} tone={tone} />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="t-body font-semibold text-ink">{label}</span>
          {tag && <span className="px-1.5 py-0.5 rounded-md bg-gold-50 text-gold-800 t-label font-semibold leading-none">{tag}</span>}
        </span>
        <span className="block t-label text-muted line-clamp-2 [overflow-wrap:anywhere]">{sub}</span>
      </span>
      {!!badge && <span className="min-w-6 h-6 px-1.5 rounded-full bg-orbit-600 text-white t-label flex items-center justify-center shrink-0">{badge}</span>}
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/**
 * "Share invite" with the code beside it: the row shares the link, the code copies itself.
 * `shareLabel`: what the row says when its tap does something else on this device (INVITE_LABEL in trip/actions.ts).
 */
export function InviteRow({ code, onShare, onCopy, shareLabel = "Share invite" }: { code: string; onShare: () => void; onCopy: () => void; shareLabel?: string }) {
  return (
    <div className="flex items-center">
      <button type="button" onClick={onShare} className="flex-1 min-w-0 min-h-16 pl-3.5 py-3 flex items-center gap-3 text-left hover:bg-well transition">
        <MenuIcon icon="share" />
        <span className="min-w-0">
          <span className="block t-body font-semibold text-ink">{shareLabel}</span>
          <span className="block t-label text-muted">Invite your group</span>
        </span>
      </button>
      <button
        type="button"
        onClick={onCopy}
        aria-label={`Copy invite code ${code}`}
        className="mr-3 ml-2 min-h-11 px-3.5 rounded-full bg-gold-50 hover:bg-gold-400 text-gold-800 hover:text-ongold t-label font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
      >
        {code}
        <Icon name="copy" className="w-3.5 h-3.5" strokeWidth={2.3} />
      </button>
    </div>
  );
}

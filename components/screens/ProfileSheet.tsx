"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { repo } from "@/lib/repo";
import { getPrefs, setPrefs, subscribePrefs, type ThemeMode } from "@/lib/storage";
import type { AppUser } from "@/lib/types";
import { isValidUpi, normalizeUpi } from "@/lib/upi";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";

/** Edit display name + UPI ID and app appearance. Changes flow to every orbit you're in. */
export function ProfileSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [name, setName] = useState(user.name);
  const [upi, setUpi] = useState(user.upiId ?? "");
  const theme = useSyncExternalStore(
    subscribePrefs,
    () => getPrefs().theme,
    () => "light" as ThemeMode,
  );
  const upiError = upi.trim() && !isValidUpi(upi) ? "Use the format name@bank, e.g. shiv@okhdfcbank" : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || upiError) return;
    const u = await auth().updateProfile({ name, upiId: upi.trim() ? normalizeUpi(upi) : null });
    await repo().syncMemberProfile(u);
    toast("Profile updated in all your orbits");
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title="Your profile">
      <form onSubmit={save} className="space-y-4">
        <p className="t-label font-medium text-muted -mt-2">{user.email ?? "Profile on this device"}</p>

        <div>
          <span className={labelCls}>Appearance</span>
          <div className="grid grid-cols-2 gap-1.5 bg-well p-1 rounded-2xl border border-line" role="radiogroup" aria-label="Appearance">
            {(
              [
                { key: "light", label: "☀️ Sage Light" },
                { key: "dark", label: "🌙 Starlight Dark" },
              ] as const
            ).map((opt) => {
              const active = theme === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPrefs({ theme: opt.key })}
                  className={cn(
                    "py-2 px-3 rounded-xl t-label transition",
                    active ? "bg-card text-orbit-700 shadow-xs font-bold" : "text-muted hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="ps-name">
            Display Name
          </label>
          <input id="ps-name" required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="ps-upi">
            UPI ID <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="ps-upi"
            value={upi}
            onChange={(e) => setUpi(e.target.value)}
            placeholder="e.g., shiv@okhdfcbank"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="email"
            className={cn(inputCls, upiError && "border-rose-400")}
          />
          <p className={cn("t-caption font-medium mt-1", upiError ? "text-rose-500 font-semibold" : "text-muted")}>
            {upiError ?? "Friends can pay you back in one tap from Who Owes Whom."}
          </p>
        </div>
        <button type="submit" disabled={!name.trim() || !!upiError} className={primaryBtn}>
          Save
        </button>
      </form>
    </Sheet>
  );
}

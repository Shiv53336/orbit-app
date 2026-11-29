"use client";

import { useState, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { repo } from "@/lib/repo";
import type { AppUser } from "@/lib/types";
import { isValidUpi, normalizeUpi } from "@/lib/upi";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";

/** Edit display name + UPI ID after onboarding. Changes flow to every orbit you're in. */
export function ProfileSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [name, setName] = useState(user.name);
  const [upi, setUpi] = useState(user.upiId ?? "");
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
      <form onSubmit={save} className="space-y-3.5">
        <p className="text-xs text-slate-500 -mt-2">{user.email ?? "Profile on this device"}</p>
        <div>
          <label className={labelCls} htmlFor="ps-name">
            Display Name
          </label>
          <input id="ps-name" required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="ps-upi">
            UPI ID <span className="font-normal text-slate-400">(optional)</span>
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
            className={cn(inputCls, upiError && "border-rose-300")}
          />
          <p className={cn("text-[11px] mt-1", upiError ? "text-rose-600 font-semibold" : "text-slate-400")}>{upiError ?? "Friends can pay you back in one tap from Who Owes Whom."}</p>
        </div>
        <button type="submit" disabled={!name.trim() || !!upiError} className={primaryBtn}>
          Save
        </button>
      </form>
    </Sheet>
  );
}

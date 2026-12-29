"use client";

import { NAME_MAX } from "@/lib/names";
import { stopPush } from "@/lib/push";
import { openAgencySetup, setHomeMode, useAgencyState } from "@/lib/agency";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { confirmAction } from "../ui/Confirm";
import { hasWaitingPhotos } from "@/lib/waitingPhotos";
import { signOutClears, wipeLocalData } from "@/lib/wipe";
import { PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { isNative } from "@/lib/native";
import { repo } from "@/lib/repo";
import { getPrefs, setPrefs, subscribePrefs, type ThemeMode } from "@/lib/storage";
import type { AppUser } from "@/lib/types";
import { hasWaitingPlans } from "@/lib/waitingPlan";
import { isValidUpi, normalizeUpi } from "@/lib/upi";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";
import { DeleteAccountSheet } from "./DeleteAccountSheet";

/** Edit display name + UPI ID and app appearance. Changes flow to every orbit you're in. */
export function ProfileSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [name, setName] = useState(user.name);
  const [upi, setUpi] = useState(user.upiId ?? "");
  const [deleting, setDeleting] = useState(false);
  const agencyState = useAgencyState(user.id);
  const theme = useSyncExternalStore(
    subscribePrefs,
    () => getPrefs().theme,
    () => "light" as ThemeMode,
  );
  const upiError = upi.trim() && !isValidUpi(upi) ? "Use the format name@bank, like yourname@upi" : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || upiError) return;
    const u = await auth().updateProfile({ name, upiId: upi.trim() ? normalizeUpi(upi) : null });
    await repo().syncMemberProfile(u);
    toast("Profile updated");
    onClose();
  }

  if (deleting) return <DeleteAccountSheet user={user} onClose={() => setDeleting(false)} />;

  return (
    <Sheet open onClose={onClose} title="Your profile">
      <form onSubmit={save} className="space-y-4">
        <p className="t-label text-muted -mt-2">{user.email ?? "Profile on this device"}</p>

        <div>
          <span className={labelCls}>Appearance</span>
          <div className="grid grid-cols-2 gap-1.5 bg-well p-1 rounded-2xl border border-line" role="radiogroup" aria-label="Appearance">
            {(
              [
                { key: "light", label: "Light", icon: "sun" },
                { key: "dark", label: "Dark", icon: "moon" },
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
                    "min-h-11 px-3 rounded-xl t-body transition inline-flex items-center justify-center gap-2",
                    active ? "bg-card text-ink shadow-xs font-semibold" : "text-muted font-semibold hover:text-ink",
                  )}
                >
                  <Icon name={opt.icon} className="w-4 h-4" strokeWidth={2} />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="ps-name">
            Display name
          </label>
          <input id="ps-name" required maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="ps-upi">
            UPI ID <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="ps-upi"
            value={upi}
            onChange={(e) => setUpi(e.target.value)}
            placeholder="e.g., yourname@upi"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="email"
            className={cn(inputCls, upiError && "border-danger")}
          />
          <p className={cn("t-label mt-1", upiError ? "text-danger font-semibold" : "text-muted")}>
            {upiError ?? "Friends can pay you back in one tap from Who pays whom in Expenses."}
          </p>
        </div>
        <button type="submit" disabled={!name.trim() || !!upiError} className={primaryBtn}>
          Save
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          onClose();
          if (agencyState.agency) setHomeMode(user.id, "agency");
          else openAgencySetup(user.id, true);
        }}
        className="w-full min-h-16 px-3.5 py-2.5 rounded-2xl bg-card border border-line flex items-center gap-3 text-left"
      >
        <span aria-hidden className="w-11 h-11 rounded-xl bg-gold-50 text-gold-800 flex items-center justify-center shrink-0">
          <Icon name="bag" className="w-5 h-5" strokeWidth={1.9} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block t-body font-semibold text-ink break-words">{agencyState.agency ? agencyState.agency.name : "Are you a travel agency?"}</span>
          <span className="block t-label text-muted">{agencyState.agency ? "Open your agency's trips" : "Run your client trips on Orbit"}</span>
        </span>
        <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
      </button>
      <button
        type="button"
        onClick={async () => {
          // Signing out clears this phone's copy of the trips, photos and vault files, so the next person to use
          // it doesn't find them. Not while something is still waiting to upload: that would lose it.
          const cloud = auth().provider === "google";
          const saved = !cloud || (!hasWaitingPlans(user.id) && !hasWaitingPhotos() && (await repo().allSaved().catch(() => false)));
          if (!saved) {
            const go = await confirmAction({
              title: "Some changes haven't uploaded yet",
              message: "Photos, files or edits made on this phone are still waiting for a connection. If you sign out now they stay on this phone, with your trips, until you sign in here again. Everything already uploaded is safe.",
              confirmLabel: "Sign out anyway",
            });
            if (!go) return;
          }
          onClose();
          await stopPush(user.id);
          await auth().signOut();
          if (signOutClears(cloud, saved)) {
            await wipeLocalData({ firestore: true });
            // The local database was closed to clear it: start afresh at the sign-in screen
            window.location.reload();
            return;
          }
          toast("Signed out");
        }}
        className="w-full min-h-12 rounded-2xl bg-card border border-line text-ink hover:text-danger hover:border-danger-line t-body font-semibold inline-flex items-center justify-center gap-2 transition"
      >
        <Icon name="logout" className="w-[18px] h-[18px]" strokeWidth={2} />
        Sign out
      </button>
      <div className="flex items-center justify-center gap-2 t-label font-semibold text-muted">
        <a href={TERMS_URL} target={isNative() ? undefined : "_blank"} rel="noopener" className="min-h-11 px-1.5 inline-flex items-center hover:text-ink underline-offset-2 hover:underline">
          Terms
        </a>
        <span aria-hidden>·</span>
        <a href={PRIVACY_URL} target={isNative() ? undefined : "_blank"} rel="noopener" className="min-h-11 px-1.5 inline-flex items-center hover:text-ink underline-offset-2 hover:underline">
          Privacy
        </a>
        <span aria-hidden>·</span>
        <button type="button" onClick={() => setDeleting(true)} className="min-h-11 px-1.5 inline-flex items-center hover:text-danger underline-offset-2 hover:underline">
          Delete account
        </button>
      </div>
    </Sheet>
  );
}

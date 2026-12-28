"use client";

import { useState, type FormEvent } from "react";
import { DELETE_CONFIRMATION, PLAY_SUBSCRIPTIONS_URL, deletionWarnings } from "@/lib/account";
import { useEntitlement } from "@/lib/billing";
import { auth } from "@/lib/auth";
import type { AppUser } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { inputCls, labelCls } from "../ui/form";

/** Profile → Delete account. Typed confirmation, then the account and its data are gone for good. */
export function DeleteAccountSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cloud = auth().provider === "google";
  const bought = deletionWarnings(useEntitlement(cloud ? user.id : null));
  const ready = typed.trim().toUpperCase() === DELETE_CONFIRMATION && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await auth().deleteAccount(); // reloads the app when it's done
    } catch (err) {
      setBusy(false);
      setError((err as Error)?.message || "Couldn't delete your account. Check your connection and try again.");
    }
  }

  return (
    <Sheet open onClose={busy ? () => undefined : onClose} title="Delete account">
      <form onSubmit={submit} className="space-y-4">
        <p className="t-label text-muted -mt-2">{user.email ?? "Profile on this device"}</p>

        <div className="rounded-2xl border border-danger-line bg-danger-tint p-4 space-y-2">
          <p className="t-body font-semibold text-danger inline-flex items-center gap-2">
            <Icon name="trash" className="w-4 h-4" strokeWidth={2} />
            This can&apos;t be undone
          </p>
          <ul className="t-label text-ink/80 space-y-1.5 list-disc pl-4">
            {cloud ? (
              <>
                <li>Trips where you&apos;re the only member are deleted with their photos, expenses and files.</li>
                <li>
                  In shared trips you leave the group. What you added there stays for the others, under your name, without your UPI ID. If you were the
                  admin, the next member becomes admin.
                </li>
                <li>Your profile, private vault files and pending join requests are deleted.</li>
                <li>Your sign-in for Orbit is removed. You can sign up again later as a new user.</li>
              </>
            ) : (
              <li>Everything Orbit saved on this phone is deleted.</li>
            )}
          </ul>
        </div>

        {bought.pro && (
          <div className="rounded-2xl border border-line bg-well p-4 space-y-1.5">
            <p className="t-body font-semibold text-ink">Cancel Orbit Pro first</p>
            <p className="t-label text-ink/80">
              Deleting your account doesn&apos;t cancel your subscription. Google Play keeps charging for it until you cancel it there.
            </p>
            <a href={PLAY_SUBSCRIPTIONS_URL} target="_blank" rel="noreferrer" className="t-label font-semibold text-ink underline inline-flex items-center min-h-11">
              Open subscriptions in Google Play
            </a>
          </div>
        )}
        {bought.passes > 0 && (
          <p className="t-label text-ink/80">
            You have {bought.passes} unused {bought.passes === 1 ? "pass" : "passes"}. {bought.passes === 1 ? "It is" : "They are"} deleted with your account and can&apos;t be
            brought back.
          </p>
        )}

        <div>
          <label className={labelCls} htmlFor="da-confirm">
            Type {DELETE_CONFIRMATION} to confirm
          </label>
          <input
            id="da-confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            className={inputCls}
          />
        </div>

        {error && <p className="t-label font-semibold text-danger">{error}</p>}

        <button
          type="submit"
          disabled={!ready}
          className={cn(
            "w-full py-3.5 rounded-2xl bg-danger-solid hover:bg-danger-solid/90 active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none text-white t-body font-semibold transition",
          )}
        >
          {busy ? "Deleting…" : "Delete my account"}
        </button>
        <button type="button" onClick={onClose} disabled={busy} className="w-full py-3 rounded-2xl text-muted hover:text-ink t-body font-semibold">
          Cancel
        </button>
      </form>
    </Sheet>
  );
}

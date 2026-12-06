"use client";

import { useState, type FormEvent } from "react";
import { DELETE_CONFIRMATION } from "@/lib/account";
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
        <p className="t-label font-medium text-muted -mt-2">{user.email ?? "Profile on this device"}</p>

        <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 space-y-2">
          <p className="t-body font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-2">
            <Icon name="trash" className="w-4 h-4" strokeWidth={2} />
            This can&apos;t be undone
          </p>
          <ul className="t-caption text-ink/80 space-y-1.5 list-disc pl-4">
            {cloud ? (
              <>
                <li>Orbits where you&apos;re the only member are deleted with their photos, expenses and files.</li>
                <li>
                  In shared orbits you leave the group. What you added there stays for the others, under your name, without your UPI ID. If you were the
                  admin, the next member becomes admin.
                </li>
                <li>Your profile, private vault files and pending join requests are deleted.</li>
                <li>Your Google sign-in for Orbit is removed. You can sign up again later as a new user.</li>
              </>
            ) : (
              <li>Everything Orbit saved on this phone is deleted.</li>
            )}
          </ul>
        </div>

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

        {error && <p className="t-caption font-semibold text-rose-600">{error}</p>}

        <button
          type="submit"
          disabled={!ready}
          className={cn(
            "w-full py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none text-white font-semibold text-sm transition",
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

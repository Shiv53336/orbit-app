"use client";

import { useMemo, useState, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import type { AppUser } from "@/lib/types";
import { initialOf } from "../ui/Avatar";
import { Icon, OrbitLogo } from "../ui/Icon";
import { CloseButton, Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";

const AVATAR_BG = ["bg-indigo-600", "bg-emerald-600", "bg-amber-600", "bg-rose-600", "bg-sky-600", "bg-violet-600"];

/**
 * "Choose an account" sheet. v0 lists the profiles saved on this device;
 * with Firebase connected, the Google button opens Google's own picker instead
 * and this sheet isn't used.
 */
export function AccountSheet({ open, onClose, onSignedIn }: { open: boolean; onClose: () => void; onSignedIn: (u: AppUser) => void }) {
  const known = useMemo(() => (open ? auth().knownUsers() : []), [open]);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const showForm = adding || known.length === 0;

  async function signIn(identifier: string) {
    setBusy(true);
    try {
      const u = await auth().signIn(identifier);
      setAdding(false);
      setValue("");
      onSignedIn(u);
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (value.trim()) signIn(value);
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        setAdding(false);
        onClose();
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <OrbitLogo size="sm" />
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Choose an account</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              to continue to <strong>Orbit</strong>
            </p>
          </div>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      {busy ? (
        <div className="py-6 flex flex-col items-center justify-center space-y-3">
          <div className="w-8 h-8 rounded-full border-[3px] border-indigo-200 dark:border-slate-700 border-t-indigo-600 animate-spin" />
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Signing in…</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          {known.map((u, i) => (
            <button
              key={u.id}
              type="button"
              onClick={() => signIn(u.email ?? u.name)}
              className="w-full p-3.5 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left transition"
            >
              <span className={cn("w-10 h-10 rounded-full text-white text-sm font-extrabold flex items-center justify-center shrink-0", AVATAR_BG[i % AVATAR_BG.length])}>{initialOf(u.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-extrabold text-slate-900 dark:text-white truncate">{u.name}</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">{u.email ?? "Profile on this device"}</span>
              </span>
            </button>
          ))}

          {showForm ? (
            <form onSubmit={submit} className="p-3.5 bg-white dark:bg-slate-900/60 space-y-2.5">
              <label htmlFor="acct-id" className="block text-xs font-extrabold text-slate-800 dark:text-slate-200">
                Email or name
              </label>
              <input
                id="acct-id"
                autoFocus={known.length > 0}
                autoComplete="email"
                autoCapitalize="none"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-base md:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
              <button type="submit" disabled={!value.trim()} className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold transition">
                Continue
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="w-full p-3.5 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left transition"
            >
              <span className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <Icon name="users" className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-slate-800 dark:text-slate-200">Use another account</span>
                <span className="block text-[10px] text-slate-400">Sign in with a different email</span>
              </span>
            </button>
          )}
        </div>
      )}

      <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center leading-relaxed">
        Orbit only uses your name and email for trip invites and expense splits.
        {auth().provider === "device" && (
          <>
            <br />
            v0: accounts are saved on this device. Google sign-in switches on with cloud sync.
          </>
        )}
      </p>
    </Sheet>
  );
}

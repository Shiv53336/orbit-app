"use client";

import { useEffect, useState, type FormEvent } from "react";
import { DELETE_CONFIRMATION } from "@/lib/account";
import { auth } from "@/lib/auth";
import type { AppUser } from "@/lib/types";
import { DELETED_FLAG } from "@/lib/wipe";
import { inputCls, labelCls } from "../ui/form";

/** /delete-account: sign in with Google, type DELETE, and the account is deleted (same Cloud Function as the app). */
export function DeleteOnWeb() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [done, setDone] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(DELETED_FLAG)) {
        sessionStorage.removeItem(DELETED_FLAG);
        setDone(true);
      }
    } catch {
      /* sessionStorage blocked */
    }
    const a = auth();
    setUser(a.current());
    return a.onChange(setUser);
  }, []);

  async function run<T>(fn: () => Promise<T>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error)?.message || "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (typed.trim().toUpperCase() !== DELETE_CONFIRMATION) return;
    await run(() => auth().deleteAccount()); // reloads this page when it's done
  }

  const box = "mt-3 rounded-2xl border border-line bg-card p-4 space-y-3";

  if (done) {
    return (
      <div className={box} role="status">
        <p className="font-semibold">Your Orbit account was deleted.</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={box}>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => auth().signIn())}
          className="w-full py-3 rounded-2xl bg-card border border-line hover:bg-well t-body font-semibold disabled:opacity-45"
        >
          {busy ? "Opening Google…" : "Sign in with Google"}
        </button>
        {error && <p className="t-caption font-semibold text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={box}>
      <p className="t-body">
        Signed in as <b>{user.email ?? user.name}</b>.{" "}
        <button type="button" onClick={() => run(() => auth().signOut())} className="underline underline-offset-2 text-muted">
          Not you?
        </button>
      </p>
      <div>
        <label className={labelCls} htmlFor="dw-confirm">
          Type {DELETE_CONFIRMATION} to confirm
        </label>
        <input
          id="dw-confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          className={inputCls}
        />
      </div>
      {error && <p className="t-caption font-semibold text-danger">{error}</p>}
      <button
        type="submit"
        disabled={busy || typed.trim().toUpperCase() !== DELETE_CONFIRMATION}
        className="w-full py-3.5 rounded-2xl bg-danger-solid hover:bg-danger-solid/90 disabled:opacity-45 text-white font-semibold text-sm"
      >
        {busy ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}

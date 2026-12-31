"use client";

import { useEffect, useState, type FormEvent } from "react";
import { DELETE_CONFIRMATION } from "@/lib/account";
import { auth } from "@/lib/auth";
import { emailLinkEnabled } from "@/lib/authEmail";
import { clearIncomingEmailLink, clearPendingEmail, readPendingEmail, useIncomingEmailLink } from "@/lib/emailLinkInbox";
import type { AppUser } from "@/lib/types";
import { DELETED_FLAG } from "@/lib/wipe";
import { EmailAsk, EmailFinish } from "../login/EmailLink";
import { inputCls, labelCls } from "../ui/form";

/** The sign-in link comes back to this page, not to the app */
const EMAIL_ASK = { path: "/delete-account" };

/** /delete-account: sign in (Google, or a link by email), type DELETE, and the account is deleted (same Cloud Function as the app). */
export function DeleteOnWeb() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [done, setDone] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A sign-in link from an email opened this page
  const emailLink = useIncomingEmailLink();
  /** null: the email form is closed. Otherwise the address it starts with */
  const [emailForm, setEmailForm] = useState<string | null>(null);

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

  if (!user && emailLink) {
    return (
      <div className={box}>
        <EmailFinish
          link={emailLink}
          onSignedIn={clearIncomingEmailLink}
          onAskAgain={() => {
            setEmailForm(readPendingEmail()?.email ?? "");
            clearPendingEmail();
            clearIncomingEmailLink();
          }}
          onCancel={clearIncomingEmailLink}
        />
      </div>
    );
  }

  if (!user) {
    const emailOn = emailLinkEnabled() || emailForm !== null;
    return (
      <div className={box}>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => auth().signIn())}
          className="w-full min-h-12 py-3 rounded-2xl bg-card border border-line hover:bg-well t-body font-semibold disabled:opacity-45"
        >
          {busy ? "Opening Google…" : "Sign in with Google"}
        </button>
        {error && <p className="t-label font-semibold text-danger">{error}</p>}
        {emailOn &&
          (emailForm === null ? (
            <button type="button" onClick={() => setEmailForm("")} className="w-full min-h-12 py-3 rounded-2xl bg-card border border-line hover:bg-well t-body font-semibold">
              Email me a sign-in link
            </button>
          ) : (
            <div className="pt-3 border-t border-line">
              <EmailAsk ask={EMAIL_ASK} initialEmail={emailForm} />
            </div>
          ))}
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
      {error && <p className="t-label font-semibold text-danger">{error}</p>}
      <button
        type="submit"
        aria-busy={busy || undefined}
        disabled={busy || typed.trim().toUpperCase() !== DELETE_CONFIRMATION}
        className="w-full py-3.5 rounded-2xl bg-danger-solid hover:bg-danger-solid/90 waiting text-white t-body font-semibold"
      >
        {busy ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}

"use client";

import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { auth, type EmailLinkAsk } from "@/lib/auth";
import {
  askReduce,
  askStart,
  emailTypoHint,
  finishReduce,
  finishStart,
  fmtWait,
  nextPending,
  openInAppUrl,
  problemOf,
  problemText,
  resendLeft,
  type AskState,
  type EmailLink,
  type FinishState,
} from "@/lib/authEmail";
import { clearPendingEmail, readPendingEmail, savePendingEmail } from "@/lib/emailLinkInbox";
import { useNow } from "@/lib/hooks";
import { isNative } from "@/lib/native";
import type { AppUser } from "@/lib/types";
import { Button, buttonCls } from "../ui/Button";
import { TextField } from "../ui/Field";
import { Icon } from "../ui/Icon";

/**
 * "Email me a sign-in link", for people with no Google account on the phone they hold.
 *   EmailAsk     type the address -> "Check your email" (wrong address, send again after a wait)
 *   EmailFinish  the link was opened: signs in, or asks for the address again on another phone or browser
 * Used on the sign-in screen (LoginFlow) and on /delete-account. The rules are in lib/authEmail.ts.
 */

const linkBtn = "min-h-12 px-2 -mx-2 t-label font-semibold text-orbit-700 underline underline-offset-2";

function Problem({ children }: { children: string }) {
  return (
    <p role="alert" className="t-label font-semibold text-danger">
      {children}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Asking for a link
// ---------------------------------------------------------------------------

/** `initialEmail`: the address to start the form with (asking again after a link expired). */
export function EmailAsk({ ask, initialEmail = "", autoFocus = false }: { ask: EmailLinkAsk; initialEmail?: string; autoFocus?: boolean }) {
  const [state, dispatch] = useReducer(askReduce, null, (): AskState => {
    const start = askStart(readPendingEmail(), Date.now());
    return start.step === "enter" ? { ...start, email: initialEmail } : start;
  });
  // Only the device (test) provider hands a link back: it sends no email
  const [testLink, setTestLink] = useState<string | null>(null);
  const sending = state.step === "sending";

  // The email goes out when the form (or "Send again") moves to "sending"
  const started = useRef<AskState | null>(null);
  useEffect(() => {
    if (state.step !== "sending" || started.current === state) return;
    started.current = state;
    auth()
      .sendEmailLink(state.email, ask)
      .then((res) => {
        const pending = nextPending(state.again, state.email, Date.now(), ask.inviteCode);
        savePendingEmail(pending);
        setTestLink(res.testLink);
        dispatch({ type: "sent", pending });
      })
      .catch((err) => dispatch({ type: "failed", problem: problemOf(err, "send") }));
  }, [state, ask]);

  if (state.step === "sent" || (state.step === "sending" && state.again)) {
    const sent = state.step === "sent" ? state : state.again!;
    return (
      <Sent
        email={sent.email}
        sentAt={sent.sentAt}
        sends={sent.sends}
        sending={sending}
        problem={state.step === "sent" && state.problem ? problemText(state.problem) : null}
        testLink={testLink}
        onResend={() => dispatch({ type: "resend", now: Date.now() })}
        onWrongAddress={() => {
          clearPendingEmail();
          setTestLink(null);
          dispatch({ type: "wrongAddress" });
        }}
      />
    );
  }

  const email = state.email;
  const hint = emailTypoHint(email);
  function submit(e: FormEvent) {
    e.preventDefault();
    dispatch({ type: "submit" });
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="t-body text-muted">We&apos;ll email you a link. Open it on this device and you&apos;re signed in. No password to remember.</p>
      <div>
        <TextField
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder="name@example.com"
          value={email}
          disabled={sending}
          onChange={(e) => dispatch({ type: "typed", email: e.target.value })}
          error={state.step === "enter" && state.problem ? problemText(state.problem) : undefined}
          className="min-h-12 bg-card font-semibold"
        />
        {hint && !sending && (
          <button type="button" onClick={() => dispatch({ type: "typed", email: hint })} className={linkBtn}>
            Did you mean {hint}?
          </button>
        )}
      </div>
      <Button type="submit" size="lg" full icon="send" loading={sending}>
        {sending ? "Sending" : "Email me a link"}
      </Button>
    </form>
  );
}

function Sent({
  email,
  sentAt,
  sends,
  sending,
  problem,
  testLink,
  onResend,
  onWrongAddress,
}: {
  email: string;
  sentAt: number;
  sends: number;
  sending: boolean;
  problem: string | null;
  testLink: string | null;
  onResend: () => void;
  onWrongAddress: () => void;
}) {
  const now = useNow(1000).getTime();
  const left = resendLeft({ sentAt, sends }, now);
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-full bg-success-tint text-success flex items-center justify-center shrink-0" aria-hidden>
          <Icon name="send" className="w-5 h-5" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1" role="status">
          <h3 className="t-title text-ink">Check your email</h3>
          <p className="t-body text-muted mt-0.5">
            We sent a link to <strong className="text-ink [overflow-wrap:anywhere]">{email}</strong>. Open it on this device to sign in.
          </p>
        </div>
      </div>

      {testLink && (
        <div className="rounded-2xl p-3 bg-gold-50 border border-gold-200 space-y-2.5">
          <p className="t-label text-gold-800">Test build: no email was sent. This button is the link.</p>
          <a href={testLink} className={buttonCls({ variant: "primary", size: "md", full: true, className: "no-underline" })}>
            Open the test link
          </a>
        </div>
      )}

      {problem && <Problem>{problem}</Problem>}

      <div className="space-y-1">
        <Button variant="secondary" size="lg" full disabled={left > 0} loading={sending} onClick={onResend}>
          {sending ? "Sending" : left > 0 ? `Send again in ${fmtWait(left)}` : "Send again"}
        </Button>
        <p className="t-label text-muted text-center pt-2">Nothing after a minute? Look in your spam or junk folder.</p>
        <div className="text-center">
          <button type="button" onClick={onWrongAddress} disabled={sending} className={linkBtn}>
            Wrong address? Change it
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Finishing with an opened link
// ---------------------------------------------------------------------------

function isAndroidBrowser(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

/**
 * `onSignedIn`: the person is in. `onAskAgain`: they want a new link (this one expired or was used).
 * `onCancel`: back to the other ways to sign in.
 */
export function EmailFinish({ link, onSignedIn, onAskAgain, onCancel }: { link: EmailLink; onSignedIn: (u: AppUser) => void; onAskAgain: () => void; onCancel: () => void }) {
  const [state, dispatch] = useReducer(finishReduce, null, (): FinishState => finishStart(link, readPendingEmail(), { native: isNative(), android: isAndroidBrowser() }, Date.now()));
  const latest = useRef(onSignedIn);
  useEffect(() => {
    latest.current = onSignedIn;
  });

  // One try per "finishing": a link works once, so a second call would only report "already used"
  const started = useRef<FinishState | null>(null);
  useEffect(() => {
    if (state.step !== "finishing" || started.current === state) return;
    started.current = state;
    const email = state.email;
    // A tick later: on a page opened by the link this runs before the app has started listening for the sign-in
    Promise.resolve()
      .then(() => auth().finishEmailLink(link.href, email))
      .then((u) => {
        clearPendingEmail();
        dispatch({ type: "finished" });
        latest.current(u);
      })
      .catch((err) => dispatch({ type: "failed", problem: problemOf(err, "finish") }));
  }, [state, link.href]);

  if (state.step === "handoff") {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="t-headline text-ink">Finish signing in</h2>
          <p className="t-body text-muted mt-1">You asked for this link in the Orbit app. Go back to the app to finish there.</p>
        </div>
        <div className="space-y-2.5">
          <a href={openInAppUrl(link)} className={buttonCls({ variant: "primary", size: "lg", full: true, className: "no-underline" })}>
            Open in the Orbit app
          </a>
          <Button variant="secondary" size="lg" full onClick={() => dispatch({ type: "stayHere", pending: readPendingEmail(), now: Date.now() })}>
            Sign in in this browser instead
          </Button>
        </div>
      </div>
    );
  }

  if (state.step === "failed") {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="t-headline text-ink">This link can&apos;t sign you in</h2>
          <p role="alert" className="t-body text-muted mt-1">
            {problemText(state.problem)}
          </p>
        </div>
        <div className="space-y-2.5">
          {(state.problem === "expired" || state.problem === "used") && (
            <Button size="lg" full icon="send" onClick={onAskAgain}>
              Email me a new link
            </Button>
          )}
          <Button variant="secondary" size="lg" full onClick={onCancel}>
            Back to sign-in
          </Button>
        </div>
      </div>
    );
  }

  if (state.step === "confirm") {
    function submit(e: FormEvent) {
      e.preventDefault();
      dispatch({ type: "submit" });
    }
    return (
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <h2 className="t-headline text-ink">Confirm your email</h2>
          <p className="t-body text-muted mt-1">
            This link was opened on a different phone or browser from the one that asked for it. To keep your account safe, type the email address the link was sent to.
          </p>
          {link.fromApp && !isNative() && <p className="t-label text-muted mt-2">You asked for it in the Orbit app. To sign in there, open the email on that phone.</p>}
        </div>
        <TextField
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="name@example.com"
          value={state.email}
          onChange={(e) => dispatch({ type: "typed", email: e.target.value })}
          error={state.problem ? problemText(state.problem) : undefined}
          className="min-h-12 bg-card font-semibold"
        />
        <div className="space-y-2.5">
          <Button type="submit" size="lg" full>
            Sign in
          </Button>
          <Button variant="ghost" size="lg" full onClick={onCancel}>
            Sign in another way
          </Button>
        </div>
      </form>
    );
  }

  // finishing, and the moment after "done" before the next screen takes over
  return (
    <div className="py-6 flex flex-col items-center justify-center gap-3" role="status">
      <span className="w-8 h-8 rounded-full border-[3px] border-orbit-200 border-t-orbit-600 animate-spin" aria-hidden />
      <p className="t-body font-semibold text-ink">Signing you in</p>
    </div>
  );
}

import { normalizeCode } from "./ids";
import { APP_ID } from "./legal";

/**
 * "Email me a sign-in link": the parts with no Firebase and no screen in them.
 *   ask     enter -> sending -> sent (resend after a wait, "Wrong address?")
 *   finish  the link was opened: handoff (to the Android app) | confirm (type the email again) -> finishing -> done | failed
 * The Firebase calls are in lib/auth.ts, the saved address and the opened link in lib/emailLinkInbox.ts,
 * the screens in components/login/EmailLink.tsx. Owner set-up: docs/EMAIL_SIGN_IN.md.
 */

// ---------------------------------------------------------------------------
// The one setting
// ---------------------------------------------------------------------------

/**
 * Whether the "Email me a sign-in link" button shows. NEXT_PUBLIC_EMAIL_LINK=1 switches it on and =0 off.
 * Unset: on for device sign-in and local development, off in a production build with Firebase, because
 * the Firebase console has to be set up first (docs/EMAIL_SIGN_IN.md).
 */
export function emailLinkOn(flag: string | undefined, authProvider: string | undefined, nodeEnv: string | undefined): boolean {
  const f = (flag ?? "").trim().toLowerCase();
  if (f === "1" || f === "true" || f === "on") return true;
  if (f === "0" || f === "false" || f === "off") return false;
  return authProvider === "device" || nodeEnv !== "production";
}

/** The setting as this build has it (Next.js fills the values in at build time). */
export function emailLinkEnabled(): boolean {
  return emailLinkOn(process.env.NEXT_PUBLIC_EMAIL_LINK, process.env.NEXT_PUBLIC_AUTH_PROVIDER, process.env.NODE_ENV);
}

// ---------------------------------------------------------------------------
// Email addresses
// ---------------------------------------------------------------------------

export function cleanEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Good enough to try sending: something@domain.tld with no spaces. Firebase does the real check. */
export function looksLikeEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(raw.trim());
}

const DOMAIN_TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gamil.com": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "icloud.co": "icloud.com",
};

/** "asha@gmial.com" -> "asha@gmail.com": the usual slips, offered as "Did you mean …?". null when it looks fine. */
export function emailTypoHint(raw: string): string | null {
  const email = cleanEmail(raw);
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.slice(at + 1);
  const fixed = DOMAIN_TYPOS[domain] ?? (/\.(con|cmo|vom|comm)$/.test(domain) ? domain.replace(/\.[a-z]+$/, ".com") : null);
  return fixed && fixed !== domain ? `${email.slice(0, at)}@${fixed}` : null;
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

/** Our own words in the link's return address (Firebase adds apiKey, oobCode, mode and lang to them). */
const INVITE_PARAM = "join";
const VIA_PARAM = "via";
/** The app's own link for "Open in the Orbit app": com.minionlabs.orbit://signin?… */
export const APP_SIGNIN_HOST = "signin";
/** Pages a sign-in link may come back to */
const RETURN_PATHS = ["/", "/delete-account"];

function queryOf(url: string): URLSearchParams {
  const q = url.indexOf("?");
  if (q < 0) return new URLSearchParams();
  const hash = url.indexOf("#", q);
  return new URLSearchParams(url.slice(q + 1, hash < 0 ? undefined : hash));
}

function inviteFrom(raw: string | null): string | null {
  return raw && /^ORB-?[A-Z0-9]{2,12}$/i.test(raw.trim()) ? normalizeCode(raw) : null;
}

/**
 * Where the link brings the person back to: this site (or the public site, from the Android app),
 * carrying the invite they were joining and whether they asked from the app.
 */
export function returnUrl({ origin, path = "/", inviteCode, fromApp = false }: { origin: string; path?: string; inviteCode?: string | null; fromApp?: boolean }): string {
  const q = new URLSearchParams();
  const code = inviteFrom(inviteCode ?? null);
  if (code) q.set(INVITE_PARAM, code);
  if (fromApp) q.set(VIA_PARAM, "app");
  const safePath = RETURN_PATHS.includes(path) ? path : "/";
  const query = q.toString();
  return `${origin.replace(/\/+$/, "")}${safePath}${query ? `?${query}` : ""}`;
}

export interface EmailLink {
  /** The link as it was opened: what Firebase is given to finish the sign-in */
  href: string;
  /** Firebase's one-time code (oobCode) */
  code: string;
  /** The invite the person was joining when they asked for the link */
  inviteCode: string | null;
  /** Asked for in the Android app */
  fromApp: boolean;
  /** Made by the device (test) provider: no Firebase, no email */
  test: boolean;
}

export const TEST_API_KEY = "orbit-test";

/**
 * Reads a sign-in link in any of the shapes it arrives in, or null when the address is something else:
 *   https://site/?join=ORB-X&via=app&apiKey=…&oobCode=…&mode=signIn   back on our page, in a browser
 *   https://project.firebaseapp.com/__/auth/action?mode=signIn&oobCode=…&continueUrl=…   opened straight in the Android app
 *   https://project.firebaseapp.com/__/auth/links?link=<the line above, encoded>   Firebase's link for mobile apps
 *   com.minionlabs.orbit://signin?…   "Open in the Orbit app" on our page
 */
export function parseEmailLink(url: string): EmailLink | null {
  let q = queryOf(url);
  // Firebase's mobile links wrap the real one (the same unwrapping as its own SDK)
  for (let depth = 0; depth < 2 && !q.get("oobCode"); depth++) {
    const inner = q.get("link") ?? q.get("deep_link_id");
    if (!inner) break;
    q = queryOf(inner);
  }
  const code = q.get("oobCode");
  if (q.get("mode") !== "signIn" || !code) return null;
  const back = q.get("continueUrl");
  const ours = back ? queryOf(back) : q;
  return {
    href: url,
    code,
    inviteCode: inviteFrom(ours.get(INVITE_PARAM) ?? q.get(INVITE_PARAM)),
    fromApp: (ours.get(VIA_PARAM) ?? q.get(VIA_PARAM)) === "app",
    test: q.get("apiKey") === TEST_API_KEY,
  };
}

/**
 * "Open in the Orbit app" for a link that landed in an Android browser: the same link under the app's
 * own scheme, so the app finishes the sign-in. Used when Android didn't open the app by itself.
 */
export function openInAppUrl(link: EmailLink): string {
  let q = queryOf(link.href);
  for (let depth = 0; depth < 2 && !q.get("oobCode"); depth++) {
    const inner = q.get("link") ?? q.get("deep_link_id");
    if (!inner) break;
    q = queryOf(inner);
  }
  return `intent://${APP_SIGNIN_HOST}?${q.toString()}#Intent;scheme=${APP_ID};package=${APP_ID};end`;
}

/** The page address with the sign-in words taken out, so a reload doesn't try a used link again. */
export function withoutLinkParams(href: string): string {
  const u = new URL(href);
  for (const key of ["apiKey", "oobCode", "mode", "lang", "tenantId", "continueUrl", INVITE_PARAM, VIA_PARAM]) u.searchParams.delete(key);
  return `${u.pathname}${u.search}${u.hash}`;
}

// ---------------------------------------------------------------------------
// Sending again
// ---------------------------------------------------------------------------

/** Seconds to wait before "Send again", after the 1st, 2nd, 3rd… email */
const RESEND_WAITS = [30, 60, 120, 300];

export function resendWaitSeconds(sends: number): number {
  return RESEND_WAITS[Math.min(Math.max(sends, 1), RESEND_WAITS.length) - 1];
}

/** Seconds left before another email can be sent (0: now). A clock set backwards never locks the button for longer than the wait. */
export function resendLeft(sent: { sentAt: number; sends: number }, now: number): number {
  const wait = resendWaitSeconds(sent.sends);
  const passed = Math.floor((now - sent.sentAt) / 1000);
  if (passed < 0) return wait;
  return Math.max(0, wait - passed);
}

/** 75 -> "1:15" */
export function fmtWait(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The address a link was sent to from this phone, kept so the same phone doesn't have to type it again. */
export interface PendingEmail {
  email: string;
  sentAt: number;
  /** Emails sent to this address in a row */
  sends: number;
  inviteCode?: string | null;
}

/** A day: long after any link has stopped working */
export const PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function pendingStillGood(p: PendingEmail | null | undefined, now: number): p is PendingEmail {
  return !!p && typeof p.email === "string" && looksLikeEmail(p.email) && Number.isFinite(p.sentAt) && now - p.sentAt < PENDING_MAX_AGE_MS;
}

/** The record after one more email to `email`: the count starts again for a new address. */
export function nextPending(prev: PendingEmail | null, email: string, now: number, inviteCode?: string | null): PendingEmail {
  const same = pendingStillGood(prev, now) && prev.email === cleanEmail(email);
  return { email: cleanEmail(email), sentAt: now, sends: same ? prev.sends + 1 : 1, inviteCode: inviteCode ?? null };
}

// ---------------------------------------------------------------------------
// What can go wrong
// ---------------------------------------------------------------------------

export type EmailProblem =
  /** Not an email address */
  | "bad-email"
  /** Not the address this link was sent to */
  | "wrong-email"
  | "expired"
  /** Already used, or not a working link any more */
  | "used"
  | "offline"
  | "too-many"
  /** Email link isn't enabled in the Firebase console */
  | "not-on"
  /** The return address isn't an authorised domain, or similar set-up */
  | "setup"
  | "disabled"
  | "unknown";

export class EmailLinkError extends Error {
  constructor(
    readonly problem: EmailProblem,
    message?: string,
  ) {
    super(message ?? problem);
    this.name = "EmailLinkError";
  }
}

/** Firebase's error code -> what to tell the person. `phase`: an invalid email means a typo when sending and the wrong address when finishing. */
export function problemFromCode(code: string | undefined, phase: "send" | "finish"): EmailProblem {
  switch ((code ?? "").replace(/^auth\//, "")) {
    case "invalid-email":
    case "missing-email":
      return phase === "send" ? "bad-email" : "wrong-email";
    case "expired-action-code":
      return "expired";
    case "invalid-action-code":
      return "used";
    case "network-request-failed":
      return "offline";
    case "too-many-requests":
    case "quota-exceeded":
      return "too-many";
    case "operation-not-allowed":
      return "not-on";
    case "unauthorized-continue-uri":
    case "invalid-continue-uri":
    case "missing-continue-uri":
    case "unauthorized-domain":
    case "invalid-dynamic-link-domain":
    case "invalid-hosting-link-domain":
    case "missing-android-pkg-name":
      return "setup";
    case "user-disabled":
      return "disabled";
    default:
      return "unknown";
  }
}

export function problemOf(err: unknown, phase: "send" | "finish"): EmailProblem {
  if (err instanceof EmailLinkError) return err.problem;
  return problemFromCode((err as { code?: string } | null)?.code, phase);
}

/** The words on screen for each problem. */
export function problemText(problem: EmailProblem): string {
  switch (problem) {
    case "bad-email":
      return "That doesn't look like an email address. Check it and try again.";
    case "wrong-email":
      return "That isn't the address this link was sent to. Type the address the email arrived at.";
    case "expired":
      return "This link has expired. Ask for a new one.";
    case "used":
      return "This link doesn't work any more. It may already have been used. Ask for a new one.";
    case "offline":
      return "No internet. Connect and try again.";
    case "too-many":
      return "Too many tries. Wait a few minutes, then try again.";
    case "not-on":
      return "Email sign-in isn't switched on for Orbit yet. Use Google for now.";
    case "setup":
      return "Email sign-in isn't set up for this address of Orbit yet. Use Google for now.";
    case "disabled":
      return "This account has been turned off.";
    default:
      return "Something went wrong. Try again.";
  }
}

/** Problems that a new link fixes (the others are fixed by retyping, waiting or reconnecting) */
function needsNewLink(problem: EmailProblem): boolean {
  return problem === "expired" || problem === "used" || problem === "not-on" || problem === "setup" || problem === "disabled";
}

// ---------------------------------------------------------------------------
// Asking for a link
// ---------------------------------------------------------------------------

export type AskState =
  | { step: "enter"; email: string; problem: EmailProblem | null }
  /** `again`: a resend, so a failure goes back to "sent", not to the form */
  | { step: "sending"; email: string; again: PendingEmail | null }
  | { step: "sent"; email: string; sentAt: number; sends: number; problem: EmailProblem | null };

export type AskEvent =
  | { type: "typed"; email: string }
  | { type: "submit" }
  | { type: "sent"; pending: PendingEmail }
  | { type: "failed"; problem: EmailProblem }
  /** "Wrong address?": back to the form with the address ready to fix */
  | { type: "wrongAddress" }
  | { type: "resend"; now: number };

/** Opens on "sent" when a link went out from this phone a moment ago (the sheet was closed and reopened). */
export function askStart(pending: PendingEmail | null, now: number): AskState {
  if (pendingStillGood(pending, now)) return { step: "sent", email: pending.email, sentAt: pending.sentAt, sends: pending.sends, problem: null };
  return { step: "enter", email: "", problem: null };
}

export function askReduce(state: AskState, event: AskEvent): AskState {
  switch (event.type) {
    case "typed":
      return state.step === "enter" ? { step: "enter", email: event.email, problem: null } : state;
    case "submit":
      if (state.step !== "enter") return state;
      if (!looksLikeEmail(state.email)) return { ...state, problem: "bad-email" };
      return { step: "sending", email: cleanEmail(state.email), again: null };
    case "resend":
      if (state.step !== "sent" || resendLeft(state, event.now) > 0) return state;
      return { step: "sending", email: state.email, again: { email: state.email, sentAt: state.sentAt, sends: state.sends } };
    case "sent":
      if (state.step !== "sending") return state;
      return { step: "sent", email: event.pending.email, sentAt: event.pending.sentAt, sends: event.pending.sends, problem: null };
    case "failed":
      if (state.step !== "sending") return state;
      // A resend that failed keeps the "check your email" screen: the first link may still arrive
      if (state.again && event.problem !== "bad-email") return { step: "sent", email: state.again.email, sentAt: state.again.sentAt, sends: state.again.sends, problem: event.problem };
      return { step: "enter", email: state.email, problem: event.problem };
    case "wrongAddress":
      return state.step === "sent" ? { step: "enter", email: state.email, problem: null } : state;
  }
}

// ---------------------------------------------------------------------------
// Finishing with an opened link
// ---------------------------------------------------------------------------

export type FinishState =
  /** In an Android browser, but the link was asked for in the app: offer the app first */
  | { step: "handoff" }
  /** Another phone or browser than the one that asked (Firebase needs the address again), or a retry */
  | { step: "confirm"; email: string; problem: EmailProblem | null }
  /** `saved`: the address came from this phone's memory, not from typing just now */
  | { step: "finishing"; email: string; saved: boolean }
  | { step: "failed"; problem: EmailProblem }
  | { step: "done" };

export type FinishEvent =
  /** "Sign in in this browser instead" */
  | { type: "stayHere"; pending: PendingEmail | null; now: number }
  | { type: "typed"; email: string }
  | { type: "submit" }
  | { type: "finished" }
  | { type: "failed"; problem: EmailProblem };

export function finishStart(link: EmailLink, pending: PendingEmail | null, where: { native: boolean; android: boolean }, now: number): FinishState {
  if (link.fromApp && where.android && !where.native) return { step: "handoff" };
  return afterHandoff(pending, now);
}

function afterHandoff(pending: PendingEmail | null, now: number): FinishState {
  // The same phone and browser that asked: no typing
  if (pendingStillGood(pending, now)) return { step: "finishing", email: pending.email, saved: true };
  return { step: "confirm", email: "", problem: null };
}

export function finishReduce(state: FinishState, event: FinishEvent): FinishState {
  switch (event.type) {
    case "stayHere":
      return state.step === "handoff" ? afterHandoff(event.pending, event.now) : state;
    case "typed":
      return state.step === "confirm" ? { step: "confirm", email: event.email, problem: null } : state;
    case "submit":
      if (state.step !== "confirm") return state;
      if (!looksLikeEmail(state.email)) return { ...state, problem: "bad-email" };
      return { step: "finishing", email: cleanEmail(state.email), saved: false };
    case "finished":
      return state.step === "finishing" ? { step: "done" } : state;
    case "failed":
      if (state.step !== "finishing") return state;
      if (needsNewLink(event.problem)) return { step: "failed", problem: event.problem };
      // The saved address wasn't the one for this link (a link for someone else, or an older one): just ask, nobody mistyped
      if (state.saved && event.problem === "wrong-email") return { step: "confirm", email: "", problem: null };
      return { step: "confirm", email: state.email, problem: event.problem };
  }
}

// ---------------------------------------------------------------------------
// Test links (device sign-in: no Firebase, no email)
// ---------------------------------------------------------------------------

/** A link the device provider "sent": kept on the phone so the same rules can be tried without Firebase. */
export interface TestLink {
  code: string;
  email: string;
  expiresAt: number;
  used: boolean;
}

export const TEST_LINK_MS = 15 * 60 * 1000;

/** The same answers Firebase gives: one use, a time limit, and only for the address it was sent to. null: good to sign in. */
export function checkTestLink(links: TestLink[], code: string, email: string, now: number): EmailProblem | null {
  const link = links.find((l) => l.code === code);
  if (!link || link.used) return "used";
  if (now >= link.expiresAt) return "expired";
  if (link.email !== cleanEmail(email)) return "wrong-email";
  return null;
}

"use client";

import { setAgencyIntent } from "@/lib/agency";
import { sampleOwed } from "@/lib/money";
import { track } from "@/lib/analytics";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { emailLinkEnabled, type EmailLink } from "@/lib/authEmail";
import { clearIncomingEmailLink, clearPendingEmail, readPendingEmail, useIncomingEmailLink } from "@/lib/emailLinkInbox";
import { fmtTripRange, sortTripsByPhase, tripPhase } from "@/lib/dates";
import { useInviteTrip, useMyTrips, useNow, useOnline, useTrip, type InviteState } from "@/lib/hooks";
import { setOutcome, useOutcome, type Outcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { codeFromInput, navigate, type Route } from "@/lib/router";
import { googleProblemText } from "@/lib/signInProblem";
import { NAME_MAX } from "@/lib/names";
import type { AppUser, Trip } from "@/lib/types";
import { initialOf } from "../ui/Avatar";
import { GoogleG, Icon, OrbitLogo } from "../ui/Icon";
import { Button, buttonCls } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AccountSheet } from "./AccountSheet";
import { EmailAsk, EmailFinish } from "./EmailLink";
import { IntroJourney, introSeen } from "./IntroJourney";
import { adminName, card, InviteCard, isApprovalOnly, page, primaryCta, secondaryCta, TripBadge } from "./parts";
import { PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { isNative } from "@/lib/native";

/** Leave the onboarding flow and open the app at `to`. */
export function finishOnboarding(to: Route) {
  navigate(to, { replace: true });
  setOutcome(null);
}

/** Join (open trip) or request access (approval trip), then show the matching outcome screen. */
export async function actOnInvite(trip: Trip, user: AppUser): Promise<Outcome> {
  if (trip.memberUserIds.includes(user.id)) return { kind: "welcome", tripId: trip.id, joined: false };
  if (isApprovalOnly(trip)) {
    await repo().requestToJoin(trip.id, user);
    return { kind: "requested", tripId: trip.id };
  }
  await repo().joinTrip(trip.id, user, null);
  track("trip_joined", { via: "link" });
  return { kind: "welcome", tripId: trip.id, joined: true };
}

/**
 * Screen 1 — Login & Authentication.
 *   login → (account sheet) → first time: profile → welcome | access requested
 *   returning users skip straight to the app (or the invite they opened).
 */
export function LoginFlow({ user, inviteCode }: { user: AppUser | null; inviteCode: string | null }) {
  const outcome = useOutcome();
  const invite = useInviteTrip(inviteCode, user?.id ?? null);
  // First time on this device, signed out and not arriving by an invite link: the welcome journey comes before sign-in
  const [intro, setIntro] = useState(() => !introSeen());
  const [openCode, setOpenCode] = useState(false);
  // A sign-in link from an email opened this page (or the Android app)
  const emailLink = useIncomingEmailLink();
  /** Set when a link had expired and the person asked for a new one: the address to start the form with */
  const [emailAgain, setEmailAgain] = useState<string | null>(null);
  const signedIn = !!user;
  useEffect(() => {
    // Signed in some other way while a link was waiting: it has nothing left to do
    if (signedIn && emailLink) clearIncomingEmailLink();
  }, [signedIn, emailLink]);

  if (user && outcome?.kind === "welcome") return <WelcomeStep user={user} outcome={outcome} />;
  if (user && outcome?.kind === "requested") return <RequestedStep user={user} tripId={outcome.tripId} />;
  // New on this phone: the account's own profile first, so nobody is asked for a name they already gave
  if (user?.profileCheck) return <ProfileCheckStep failed={user.profileCheck === "failed"} invite={invite} />;
  if (user && (!user.profileCompletedAt || outcome?.kind === "pending")) {
    return <ProfileStep key={user.id} user={user} invite={invite} saving={outcome?.kind === "pending"} />;
  }
  if (!user && emailLink) {
    return (
      <EmailFinishStep
        link={emailLink}
        invite={invite}
        inviteCode={inviteCode}
        onAskAgain={() => {
          setEmailAgain(readPendingEmail()?.email ?? "");
          clearPendingEmail();
          clearIncomingEmailLink();
          setIntro(false);
        }}
      />
    );
  }
  if (!user && intro && !inviteCode) {
    return (
      <IntroJourney
        onDone={({ code }) => {
          setOpenCode(code);
          setIntro(false);
        }}
      />
    );
  }
  return <LoginStep invite={invite} inviteCode={inviteCode} openCode={openCode} emailAgain={emailAgain} />;
}

// ---------------------------------------------------------------------------
// State 1: login
// ---------------------------------------------------------------------------


function LoginStep({ invite, inviteCode, openCode = false, emailAgain = null }: { invite: InviteState; inviteCode: string | null; openCode?: boolean; emailAgain?: string | null }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(emailAgain !== null);
  // The invite being joined travels in the link, so the join carries on after sign-in, on another phone too
  const emailAsk = useMemo(() => ({ inviteCode }), [inviteCode]);
  const [busy, setBusy] = useState(false);
  /** Why Google sign-in failed: under its button until it is closed or tried again, not over the button as a note would be */
  const [problem, setProblem] = useState<string | null>(null);
  const problemBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (problem) problemBox.current?.scrollIntoView({ block: "nearest" });
  }, [problem]);
  const online = useOnline();
  const svc = auth();
  const blocked = svc.requiresNetwork && !online;
  const [codeOpen, setCodeOpen] = useState(openCode);

  function onSignedIn(u: AppUser) {
    setSheetOpen(false);
    if (!u.profileCompletedAt) return; // first time: the profile step renders next
    // Returning user: an invite link opens the join screen, otherwise the hub.
    if (!inviteCode) navigate({ name: "hub" }, { replace: true });
    toast(`Welcome back, ${u.name}!`);
  }

  async function continueWithGoogle() {
    if (svc.provider === "device") {
      setSheetOpen(true);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const u = await svc.signIn();
      onSignedIn(u);
    } catch (err) {
      const msg = (err as Error).message || "";
      const leaving = /redirect/i.test(msg);
      // Sign-in did not happen: "I'm a travel agency" is forgotten, or the next person to sign in on this phone
      // would land on the agency set-up. Not when the browser is only going over to Google's page and back.
      if (!leaving) setAgencyIntent(false);
      if (leaving) toast(msg);
      else if (!/cancel/i.test(msg)) setProblem(googleProblemText(err, { emailLink: emailLinkEnabled() }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={page}>
      <div className="flex-1 flex flex-col justify-between gap-3 animate-fade-up">
        <div className="space-y-5">
          <div className="flex items-center gap-2 pt-1">
            <OrbitLogo />
            <span className="t-headline text-ink">Orbit</span>
          </div>

          {invite.status === "none" ? <Postcards /> : <InviteCard invite={invite} />}

          {invite.status === "signin" && invite.peek ? (
            <p className="t-body text-muted">Sign in to join. You&apos;ll see the plan, photos, expenses and tickets your group shares.</p>
          ) : (
            <div>
              <h1 className="t-hero leading-[1.15] font-extrabold tracking-tight text-ink">The whole trip, in one place</h1>
              <p className="t-body text-muted mt-2">Plan, share and settle up with your group. Works offline on the road.</p>
            </div>
          )}
        </div>

        <div className="space-y-2 pt-2">
          {blocked && (
            <div className="rounded-2xl p-3 bg-gold-50 border border-gold-200 flex items-start gap-2.5 animate-fade-up">
              <Icon name="wifiOff" className="w-4 h-4 text-gold-800 shrink-0 mt-0.5" />
              <p className="t-label text-gold-800">You&apos;re offline. Sign in once with internet to save your trips on this phone.</p>
            </div>
          )}

          {/* Above the buttons, so whoever can see one has this in front of them too */}
          <LegalLine lead="By continuing you agree to Orbit's" />

          <button
            type="button"
            disabled={blocked || busy}
            onClick={continueWithGoogle}
            className={cn(
              "w-full min-h-14 px-4 rounded-2xl t-body flex items-center justify-center gap-3 transition",
              blocked || busy ? "bg-well border border-line text-muted font-bold cursor-not-allowed" : "bg-orbit-600 text-white font-extrabold active:scale-[0.98]",
            )}
          >
            {busy ? (
              // The button is pale while it waits, so the wheel is dark
              <span className="w-5 h-5 rounded-full border-2 border-orbit-200 border-t-orbit-600 animate-spin shrink-0" aria-hidden />
            ) : (
              <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center shrink-0">
                <GoogleG className={cn("w-4 h-4", blocked && "opacity-40")} />
              </span>
            )}
            <span>{blocked ? "Retry when online" : busy ? "Signing in…" : "Continue with Google"}</span>
          </button>

          {problem && (
            <div ref={problemBox} role="alert" className="scroll-mb-8 rounded-2xl pl-4 bg-danger-tint border border-danger-line flex items-center gap-1 animate-fade-up">
              <p className="flex-1 min-w-0 py-3 t-label font-semibold text-danger">{problem}</p>
              <button type="button" onClick={() => setProblem(null)} aria-label="Dismiss" className="w-11 h-11 shrink-0 flex items-center justify-center text-danger">
                <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
              </button>
            </div>
          )}

          {/* Sign in with Apple goes here when the owners have an Apple developer account: first on iPhone, after Google on Android. */}

          {emailLinkEnabled() && (
            <button
              type="button"
              disabled={blocked || busy}
              onClick={() => setEmailOpen(true)}
              className="w-full min-h-14 px-4 rounded-2xl border-[1.5px] border-orbit-600 text-orbit-600 bg-card t-body font-semibold flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <Icon name="send" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
              <span>Email me a sign-in link</span>
            </button>
          )}

          {/* A code that leads nowhere can be typed again */}
          {(invite.status === "none" || invite.status === "missing") && (
            <button
              type="button"
              onClick={() => setCodeOpen(true)}
              className="w-full min-h-14 px-4 rounded-2xl border-[1.5px] border-orbit-600 text-orbit-600 bg-card t-body font-semibold flex items-center justify-center gap-2"
            >
              <Icon name="ticket" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
              <span>{invite.status === "missing" ? "Try another code" : "I have an invite code"}</span>
            </button>
          )}

          {invite.status === "none" && (
            <>
              <div className="h-2" aria-hidden />
              <button
                type="button"
                disabled={blocked || busy}
                onClick={() => {
                  // Remembered through sign-in: setup opens once the account is ready
                  setAgencyIntent(true);
                  void continueWithGoogle();
                }}
                style={{ background: "linear-gradient(150deg, color-mix(in srgb, var(--color-orbit-500) 55%, var(--color-navy)), var(--color-navy) 75%)" }}
                className="press relative overflow-hidden w-full min-h-[68px] pl-3.5 pr-3 py-3 rounded-2xl border border-gold-400/45 shadow-lift flex items-center gap-3 text-left text-white disabled:opacity-45"
              >
                {/* A soft light passes over the row now and then; still with reduced motion */}
                <span
                  aria-hidden
                  className="absolute inset-0 pointer-events-none bg-[linear-gradient(100deg,transparent_35%,rgba(255,255,255,0.14)_50%,transparent_65%)] bg-[length:200%_100%] bg-[position:200%_0] motion-safe:animate-[shimmer_4.5s_var(--ease-soft)_0.6s_infinite]"
                />
                <span aria-hidden className="relative w-[42px] h-[42px] rounded-xl bg-gold-400 text-ongold flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M2.5 21h19M8 8h3M8 12h3M8 16h3M18 13v.01M18 17v.01" />
                  </svg>
                </span>
                <span className="relative flex-1 min-w-0">
                  <span className="block t-body font-bold text-white">Are you a travel agency?</span>
                  <span className="block t-label font-semibold text-hero-muted">Run your client trips on Orbit</span>
                </span>
                <Icon name="chevronRight" className="relative w-[18px] h-[18px] text-white shrink-0" strokeWidth={2.4} />
              </button>
            </>
          )}

          <p className="t-label text-center text-muted px-4 pt-1">Your trips stay private to the people you invite. No ads, no public feed.</p>
        </div>
      </div>

      {codeOpen && <CodeSheet initial={invite.status === "missing" ? invite.code : ""} onClose={() => setCodeOpen(false)} />}
      {emailOpen && (
        <Sheet open onClose={() => setEmailOpen(false)} title="Sign in with your email">
          <EmailAsk ask={emailAsk} initialEmail={emailAgain ?? ""} autoFocus />
        </Sheet>
      )}
      <AccountSheet open={sheetOpen} onClose={() => setSheetOpen(false)} onSignedIn={onSignedIn} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// State 2: a sign-in link from an email was opened
// ---------------------------------------------------------------------------

function EmailFinishStep({ link, invite, inviteCode, onAskAgain }: { link: EmailLink; invite: InviteState; inviteCode: string | null; onAskAgain: () => void }) {
  // The link carries the invite the person was joining: back on the route, so joining carries on after sign-in
  useEffect(() => {
    if (link.inviteCode && link.inviteCode !== inviteCode) navigate({ name: "join", code: link.inviteCode }, { replace: true });
  }, [link.inviteCode, inviteCode]);

  function onSignedIn(u: AppUser) {
    clearIncomingEmailLink();
    if (!u.profileCompletedAt) return; // first time: the profile step renders next, then the invite
    // Returning user: an invite opens the join screen, otherwise Home
    if (!link.inviteCode && !inviteCode) navigate({ name: "hub" }, { replace: true });
    toast(`Welcome back, ${u.name}!`);
  }

  return (
    <section className={page}>
      <div className="flex-1 flex flex-col gap-6 animate-fade-up">
        <div className="flex items-center gap-2 pt-2">
          <OrbitLogo />
          <span className="t-headline text-ink">Orbit</span>
        </div>
        {invite.status !== "none" && <InviteCard invite={invite} />}
        <EmailFinish link={link} onSignedIn={onSignedIn} onAskAgain={onAskAgain} onCancel={clearIncomingEmailLink} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// In between: signed in on a new phone, and the account's saved profile is on its way
// ---------------------------------------------------------------------------

function ProfileCheckStep({ failed, invite }: { failed: boolean; invite: InviteState }) {
  const online = useOnline();
  // Back in signal: asked again without a tap
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) void auth().retryProfileCheck();
    wasOnline.current = online;
  }, [online]);

  return (
    <section className={page}>
      <div className="flex-1 flex flex-col gap-6 animate-fade-up">
        <div className="flex items-center gap-2 pt-2">
          <OrbitLogo />
          <span className="t-headline text-ink">Orbit</span>
        </div>
        {invite.status !== "none" && <InviteCard invite={invite} />}
        {failed ? (
          <div className="space-y-4">
            <div role="alert">
              <h2 className="t-headline text-ink">We couldn&apos;t get your profile</h2>
              <p className="t-body text-muted mt-1">You&apos;re signed in, but the connection dropped before your saved name arrived. Check your internet and try again.</p>
            </div>
            <div className="space-y-2.5">
              <Button size="lg" full onClick={() => void auth().retryProfileCheck()}>
                Try again
              </Button>
              <Button variant="secondary" size="lg" full onClick={() => void auth().signOut()}>
                Use another account
              </Button>
            </div>
          </div>
        ) : (
          <div className="py-6 flex flex-col items-center justify-center gap-3" role="status">
            <span className="w-8 h-8 rounded-full border-[3px] border-orbit-200 border-t-orbit-600 animate-spin" aria-hidden />
            <p className="t-body font-semibold text-ink">Getting your profile</p>
          </div>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// State 3: first-time profile confirmation
// ---------------------------------------------------------------------------

function ProfileStep({ user, invite, saving }: { user: AppUser; invite: InviteState; saving: boolean }) {
  const [name, setName] = useState(user.name);

  const trip = invite.status === "found" ? invite.trip : null;
  const joining = trip && !trip.memberUserIds.includes(user.id);
  // The trip's name is on the invite card above the form
  const cta = joining ? (isApprovalOnly(trip) ? "Request to join" : "Join trip") : "Continue to Orbit";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setOutcome({ kind: "pending" }); // keeps this flow on screen while the profile saves
    try {
      // Only the name here: a UPI ID is asked for in Settle up, when a trip actually has rupee balances.
      const u = await auth().updateProfile({ name });
      await repo().syncMemberProfile(u);
      const out: Outcome = trip ? await actOnInvite(trip, u) : { kind: "welcome", tripId: null, joined: false };
      if (out.kind === "welcome") {
        // No "You're in" screen in between: straight to the trip they joined, or Home.
        finishOnboarding(out.tripId ? { name: "trip", tripId: out.tripId, tab: "itinerary" } : { name: "hub" });
        toast(out.joined && trip ? `You've joined ${trip.name}` : `Welcome to Orbit, ${u.name.split(/\s+/)[0]}!`);
      } else setOutcome(out);
    } catch (err) {
      toastError((err as Error).message);
      setOutcome(null);
    }
  }

  return (
    <section className={page}>
      <form onSubmit={submit} className="flex-1 flex flex-col justify-between gap-5 animate-fade-up">
        <div className="space-y-5">
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => auth().signOut()}
              className="min-h-11 px-3 rounded-xl bg-card border border-line t-label font-semibold text-muted flex items-center gap-1"
            >
              <Icon name="chevronLeft" className="w-4 h-4" strokeWidth={2.5} />
              <span>Use another account</span>
            </button>
          </div>

          <div className="text-center space-y-2.5 pt-1">
            <div className="w-16 h-16 rounded-full bg-linear-to-br from-orbit-600 to-hero text-white t-headline flex items-center justify-center mx-auto shadow-lg shadow-orbit-600/25 ring-4 ring-card">
              {name.trim() ? initialOf(name) : "?"}
            </div>
            <div>
              <h2 className="t-headline text-ink">Confirm your trip profile</h2>
              <p className="t-label font-semibold text-muted mt-0.5">{user.email ?? "Profile on this device"}</p>
            </div>
          </div>

          {invite.status !== "none" && <InviteCard invite={invite} />}

          <div className={cn(card, "p-4 space-y-4")}>
            <div>
              <label htmlFor="prof-name" className="block t-label text-ink mb-1.5">
                Display name
              </label>
              <input
                id="prof-name"
                required
                maxLength={NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="nickname"
                className="w-full px-3.5 py-2.5 rounded-xl bg-warmbg border border-control text-base font-bold text-ink focus:outline-none focus:border-orbit-500"
              />
              <p className="t-label text-muted mt-1.5">Shown to your group on expenses, photos and the plan.</p>
            </div>
          </div>
        </div>

        <div className="pt-2 space-y-2.5">
          <button type="submit" disabled={saving || !name.trim() || invite.status === "loading"} className={primaryCta}>
            {saving ? "Saving…" : invite.status === "loading" ? "Finding your trip…" : cta}
          </button>
          <LegalLine lead="By continuing you agree to Orbit's" />
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// State 4A: welcome
// ---------------------------------------------------------------------------

function WelcomeStep({ user, outcome }: { user: AppUser; outcome: Extract<Outcome, { kind: "welcome" }> }) {
  const now = useNow(60_000);
  const myTrips = useMyTrips(user.id);
  const invited = useTrip(outcome.tripId ?? "__none");
  const trip = outcome.tripId ? (invited ?? null) : (sortTripsByPhase(myTrips ?? [], now)[0] ?? null);
  const phase = trip ? tripPhase(trip, now) : null;
  const pill = !phase ? null : phase.phase === "live" ? "On now" : phase.phase === "upcoming" ? "Next trip" : "Recent trip";

  return (
    <section className={page}>
      <div className="flex-1 flex flex-col justify-between gap-5 animate-fade-up">
        <div className="my-auto space-y-5 text-center">
          <div className="w-16 h-16 rounded-full bg-success-tint text-success flex items-center justify-center mx-auto animate-pop">
            <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" aria-hidden>
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div className="space-y-1">
            <h2 className="t-headline text-ink">Welcome, {user.name}! You&apos;re in.</h2>
            <p className="t-label text-muted">
              {outcome.joined && trip ? `You've joined ${trip.name}. Its plans, photos and expenses are ready.` : "Your Orbit profile is ready — trips you open work offline."}
            </p>
          </div>

          {trip ? (
            <div className={cn(card, "p-4 text-left flex items-center gap-3.5")}>
              <TripBadge trip={trip} />
              <div className="flex-1 min-w-0">
                <span className="inline-block t-label font-semibold px-2 py-0.5 rounded-md bg-success-tint text-success">{pill}</span>
                <h3 className="t-body font-semibold text-ink line-clamp-2 break-words mt-1">{trip.name}</h3>
                <p className="t-label font-semibold text-muted">{fmtTripRange(trip)} · Saved offline</p>
              </div>
            </div>
          ) : (
            myTrips !== null && (
              <div className={cn(card, "p-4 text-left")}>
                <h3 className="t-body font-semibold text-ink">No trips yet</h3>
                <p className="t-label text-muted mt-0.5">Create your first trip, or join one with an invite code.</p>
              </div>
            )
          )}
        </div>

        <div className="space-y-2.5">
          {outcome.joined && trip ? (
            <>
              <button type="button" onClick={() => finishOnboarding({ name: "trip", tripId: trip.id, tab: "itinerary" })} aria-label={`Open ${trip.name}`} className={primaryCta}>
                {/* The trip's name is on the card above: a long one made this a two-line button */}
                Open the trip
              </button>
              <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={secondaryCta}>
                Go to Home
              </button>
            </>
          ) : (
            <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={primaryCta}>
              Go to Home
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// State 4B: access requested → approved / declined (live)
// ---------------------------------------------------------------------------

export function RequestedStep({ user, tripId }: { user: AppUser; tripId: string }) {
  const trip = useTrip(tripId);
  if (trip === undefined) return <section className={page} />;
  if (!trip) {
    return (
      <section className={page}>
        <div className="my-auto text-center space-y-3">
          <h2 className="t-headline text-ink">This trip no longer exists</h2>
          <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={primaryCta}>
            Go to Home
          </button>
        </div>
      </section>
    );
  }

  const admin = adminName(trip);
  const approved = trip.memberUserIds.includes(user.id);
  const pending = !approved && (trip.joinRequests ?? []).some((r) => r.userId === user.id);
  const declined = !approved && !pending;

  async function withdraw() {
    await repo().removeJoinRequest(tripId, user.id);
    toast("Request withdrawn");
    finishOnboarding({ name: "hub" });
  }

  return (
    <section className={page}>
      <div className="flex-1 flex flex-col justify-between gap-5 animate-fade-up">
        <div className="my-auto space-y-4 text-center">
          <div
            key={approved ? "ok" : declined ? "no" : "wait"}
            className={cn(
              "w-16 h-16 rounded-full flex items-center justify-center mx-auto animate-pop",
              approved
                ? "bg-success-tint text-success"
                : declined
                  ? "bg-line text-muted"
                  : "bg-gold-100 text-gold-800",
            )}
          >
            {approved ? (
              <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" aria-hidden>
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            )}
          </div>

          <div className="space-y-1">
            <span
              className={cn(
                "inline-block px-2.5 py-0.5 rounded-full border t-label font-semibold",
                approved
                  ? "bg-success-tint text-success border-success-line/80"
                  : declined
                    ? "bg-well text-muted border-line"
                    : "bg-gold-50 text-gold-800 border-gold-200",
              )}
            >
              {approved ? `Approved by ${admin}` : declined ? "Not approved" : "Waiting for admin approval"}
            </span>
            <h2 className="t-headline text-ink pt-1">{approved ? "You're approved" : declined ? "Request not approved" : "Access requested"}</h2>
            <p className="t-label text-muted px-2">
              {approved ? (
                <>
                  Welcome to <strong>{trip.name}</strong>, {user.name}. Itinerary, photos, and expenses are now unlocked.
                </>
              ) : declined ? (
                <>
                  <strong>{admin}</strong> didn&apos;t approve this request. Ask them to invite you again if this was a mistake.
                </>
              ) : (
                <>
                  We&apos;ve asked <strong>{admin}</strong> (trip admin) to let you into <strong>{trip.name}</strong>. This screen updates as soon as they decide.
                </>
              )}
            </p>
          </div>

          <div className={cn(card, "p-4 text-left space-y-3")}>
            <div className="flex items-center gap-3">
              <TripBadge trip={trip} />
              <div className="min-w-0">
                <h3 className="t-body font-semibold text-ink line-clamp-2 break-words">{trip.name}</h3>
                <p className="t-label font-semibold text-muted">
                  {fmtTripRange(trip)} · Admin: {admin}
                </p>
              </div>
            </div>
            <div className="rounded-2xl p-3 bg-well border border-line flex items-start gap-2">
              <Icon name={approved ? "cloudCheck" : "shield"} className="w-4 h-4 mt-px shrink-0 text-muted" strokeWidth={2} />
              <p className={cn("t-label", approved ? "text-success font-semibold" : "text-muted")}>
                {approved ? "Offline route & documents are ready on your device." : "Only approved members can view itineraries, photos, and expenses."}
              </p>
            </div>
          </div>
          {pending && auth().provider === "device" && (
            <p className="t-label text-muted px-3">v0 tip: on this device, sign in as {admin} and approve from the trip&apos;s Settings → Join requests.</p>
          )}
        </div>

        <div className="space-y-2.5">
          {approved && (
            <button type="button" onClick={() => finishOnboarding({ name: "trip", tripId: trip.id, tab: "itinerary" })} aria-label={`Open ${trip.name}`} className={primaryCta}>
              Open the trip
            </button>
          )}
          <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={approved ? secondaryCta : declined ? primaryCta : secondaryCta}>
            Go to Home
          </button>
          {pending && (
            <button type="button" onClick={withdraw} className="w-full py-2 t-label font-semibold text-muted hover:text-danger">
              Withdraw request
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** "…you agree to Orbit's Terms of use and Privacy policy", with both linked. Shown before sign-in and on the first profile step. */
function LegalLine({ lead }: { lead: string }) {
  const link = "font-bold text-ink underline underline-offset-2 whitespace-nowrap";
  const target = isNative() ? undefined : "_blank";
  return (
    <p className="t-label text-center text-muted px-4">
      {lead}{" "}
      <a href={TERMS_URL} target={target} rel="noopener" className={link}>
        Terms of use
      </a>{" "}
      and{" "}
      <a href={PRIVACY_URL} target={target} rel="noopener" className={link}>
        Privacy policy
      </a>
      .
    </p>
  );
}

/** Three tilted cards that show what a trip in Orbit looks like: the day's plan, the photos, the money. */
function Postcards() {
  // The sample debt is in the visitor's own money (lib/money.ts sampleOwed). Set after the page is up, so the
  // page made ahead of time and the one on the phone start out the same.
  const [owed, setOwed] = useState("₹800");
  useEffect(() => setOwed(sampleOwed(typeof navigator === "undefined" ? undefined : navigator.language)), []);
  // In the page flow (not fixed positions), so larger text makes the cards taller instead of overlapping the headline.
  const card = "relative bg-card rounded-2xl shadow-[0_8px_24px_rgba(17,24,39,0.10)] p-4";
  return (
    <div className="flex flex-col pb-1" aria-hidden>
      <div className={cn(card, "mr-7 -rotate-2")}>
        <div className="flex justify-between t-label font-semibold text-muted">
          <span>Day 2 · Goa</span>
          <span>Sun</span>
        </div>
        {[
          ["09:30", "Beach shack brunch"],
          ["13:00", "Chapora Fort ride"],
          ["18:15", "Vagator sunset"],
        ].map(([t, p], i) => (
          <div key={t} className="flex items-center gap-3 mt-3">
            {/* As wide as the time is at the phone's text size */}
            <span className="min-w-11 shrink-0 t-label font-semibold text-muted">{t}</span>
            <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", i === 1 ? "bg-gold-400" : "bg-orbit-700")} />
            <span className="t-body font-semibold text-ink">{p}</span>
          </div>
        ))}
      </div>
      {/* Left out on a short phone, so the sign-in button and the line above it are on the first screen */}
      <div className={cn(card, "ml-9 -mt-3 rotate-2 space-y-2 [@media(max-height:700px)]:hidden")}>
        <div className="grid grid-cols-4 gap-1.5">
          {/* The day above in pictures: brunch at the shack, the beach, the fort, the sunset. The app's own drawings,
              which come with it, so they are here with no signal. `at` keeps the subject in the wide, low crop. */}
          {[
            ["drink", "50% 42%"],
            ["beach", "50% 38%"],
            ["fort", "50% 45%"],
            ["view", "50% 72%"],
          ].map(([kind, at]) => (
            <img key={kind} src={`/art/p-${kind}.jpg`} alt="" width={480} height={480} decoding="async" draggable={false} className="w-full h-12 rounded-lg object-cover bg-well" style={{ objectPosition: at }} />
          ))}
        </div>
        <p className="t-label text-muted">128 photos · sorted by day</p>
      </div>
      <div className={cn(card, "ml-2 mr-11 -mt-4 -rotate-1 flex items-center gap-3")}>
        <span className="w-9 h-9 rounded-full bg-gold-400 text-ongold t-body font-semibold flex items-center justify-center shrink-0">A</span>
        <span className="flex-1 min-w-0">
          <span className="block t-body font-semibold text-ink">Asha paid for fuel</span>
          <span className="block t-label text-muted">You owe {owed}</span>
        </span>
        <span className="t-label font-semibold text-orbit-600">Pay</span>
      </div>
    </div>
  );
}

/** Type or paste an invite code before signing in: it opens the same join screen an invite link does. */
function CodeSheet({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState(false);
  const code = codeFromInput(text);
  return (
    <Sheet open onClose={onClose} title="Join a trip">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^ORB-[A-Z0-9]{2,12}$/.test(code)) return setError(true);
          onClose();
          navigate({ name: "join", code });
        }}
        className="space-y-4"
      >
        <p className="t-label text-muted -mt-2">Type the code, or paste the invite you were sent. You&apos;ll sign in next.</p>
        <div>
          <input
            autoFocus
            value={text}
            onChange={(e) => {
              const v = e.target.value;
              // A pasted link or message: only its code is worth showing (as on Home, newtrip/JoinSheet)
              const found = v.length > 16 ? codeFromInput(v) : v;
              setText(found.length <= 16 ? found : v);
              setError(false);
            }}
            placeholder="e.g. GOA4K2"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Invite code"
            aria-invalid={error}
            aria-describedby={error ? "login-code-error" : undefined}
            className={cn(
              "w-full min-h-12 px-4 rounded-xl border-[1.5px] bg-card t-headline placeholder:tracking-normal placeholder:font-semibold placeholder:text-placeholder text-ink outline-none focus:border-orbit-600",
              error ? "border-danger" : "border-control",
              // Room for a whole code (ORB- and up to 12 more) on a small phone
              text.length > 10 ? "tracking-[0.06em]" : "tracking-[0.2em]",
            )}
          />
          {error && (
            <p id="login-code-error" role="alert" className="t-label font-semibold text-danger mt-2">
              There&apos;s no invite code in that. It looks like <span className="whitespace-nowrap">ORB-GOA4K2</span>.
            </p>
          )}
        </div>
        <button type="submit" disabled={text.trim().length < 3} className={buttonCls({ variant: "primary", size: "lg", full: true })}>
          Continue
        </button>
      </form>
    </Sheet>
  );
}

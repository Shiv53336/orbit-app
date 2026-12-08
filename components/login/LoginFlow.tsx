"use client";

import { useState, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { fmtTripRange, sortTripsByPhase, tripPhase } from "@/lib/dates";
import { useInviteTrip, useMyTrips, useNow, useOnline, useTrip, type InviteState } from "@/lib/hooks";
import { setOutcome, useOutcome, type Outcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { navigate, type Route } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { isValidUpi, normalizeUpi } from "@/lib/upi";
import { initialOf } from "../ui/Avatar";
import { GoogleG, Icon, OrbitLogo } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AccountSheet } from "./AccountSheet";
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
  return { kind: "welcome", tripId: trip.id, joined: true };
}

/**
 * Screen 1 — Login & Authentication.
 *   login → (account sheet) → first time: profile → welcome | access requested
 *   returning users skip straight to the app (or the invite they opened).
 */
export function LoginFlow({ user, inviteCode }: { user: AppUser | null; inviteCode: string | null }) {
  const outcome = useOutcome();
  const invite = useInviteTrip(inviteCode);
  // First time on this device, signed out and not arriving by an invite link: the welcome journey comes before sign-in
  const [intro, setIntro] = useState(() => !introSeen());
  const [openCode, setOpenCode] = useState(false);

  if (user && outcome?.kind === "welcome") return <WelcomeStep user={user} outcome={outcome} />;
  if (user && outcome?.kind === "requested") return <RequestedStep user={user} tripId={outcome.tripId} />;
  if (user && (!user.profileCompletedAt || outcome?.kind === "pending")) {
    return <ProfileStep key={user.id} user={user} invite={invite} saving={outcome?.kind === "pending"} />;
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
  return <LoginStep invite={invite} inviteCode={inviteCode} openCode={openCode} />;
}

// ---------------------------------------------------------------------------
// State 1: login
// ---------------------------------------------------------------------------


function LoginStep({ invite, inviteCode, openCode = false }: { invite: InviteState; inviteCode: string | null; openCode?: boolean }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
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
    try {
      const u = await svc.signIn();
      onSignedIn(u);
    } catch (err) {
      const msg = (err as Error).message || "Couldn't sign in with Google";
      if (!/cancel/i.test(msg)) toast(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={page}>
      <div className="flex-1 flex flex-col justify-between gap-6 animate-fade-up">
        <div className="space-y-6">
          <div className="flex items-center gap-2 pt-2">
            <OrbitLogo />
            <span className="text-xl font-extrabold tracking-tight text-ink">Orbit</span>
          </div>

          {invite.status === "none" ? <Postcards /> : <InviteCard invite={invite} />}

          <div>
            <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-tight text-ink">The whole trip, in one place</h1>
            <p className="t-body text-muted mt-2 leading-relaxed">Plan, share and settle up with your group. Works offline on the road.</p>
          </div>
        </div>

        <div className="space-y-2 pt-2">
          {blocked && (
            <div className="rounded-2xl p-3 bg-gold-50 border border-gold-200 flex items-start gap-2.5 animate-fade-up">
              <Icon name="wifiOff" className="w-4 h-4 text-gold-800 shrink-0 mt-0.5" />
              <p className="t-label text-gold-800 leading-snug">You&apos;re offline. Sign in once with internet to save your trips on this phone.</p>
            </div>
          )}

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
              <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
            ) : (
              <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center shrink-0">
                <GoogleG className={cn("w-4 h-4", blocked && "opacity-40")} />
              </span>
            )}
            <span>{blocked ? "Retry when online" : busy ? "Signing in…" : "Continue with Google"}</span>
          </button>

          {invite.status === "none" && (
            <button
              type="button"
              onClick={() => setCodeOpen(true)}
              className="w-full min-h-14 rounded-2xl border-[1.5px] border-orbit-600 text-orbit-600 bg-card t-body font-extrabold flex items-center justify-center gap-2"
            >
              <Icon name="ticket" className="w-[18px] h-[18px]" strokeWidth={2.2} />I have an invite code
            </button>
          )}

          <p className="t-caption font-medium text-center text-muted leading-relaxed px-4 pt-1">Your trips stay private to the people you invite. No ads, no public feed.</p>
          <LegalLine lead="By continuing you agree to Orbit's" />
        </div>
      </div>

      {codeOpen && <CodeSheet onClose={() => setCodeOpen(false)} />}
      <AccountSheet open={sheetOpen} onClose={() => setSheetOpen(false)} onSignedIn={onSignedIn} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// State 3: first-time profile confirmation
// ---------------------------------------------------------------------------

function ProfileStep({ user, invite, saving }: { user: AppUser; invite: InviteState; saving: boolean }) {
  const [name, setName] = useState(user.name);
  const [upi, setUpi] = useState(user.upiId ?? "");
  const upiError = upi.trim() && !isValidUpi(upi) ? "Use the format name@bank, like yourname@upi" : null;

  const trip = invite.status === "found" ? invite.trip : null;
  const joining = trip && !trip.memberUserIds.includes(user.id);
  const cta = joining ? (isApprovalOnly(trip) ? `Request Access to ${trip.name}` : `Join ${trip.name}`) : "Continue to Orbit";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || upiError || saving) return;
    setOutcome({ kind: "pending" }); // keeps this flow on screen while the profile saves
    try {
      const u = await auth().updateProfile({ name, upiId: upi.trim() ? normalizeUpi(upi) : null });
      await repo().syncMemberProfile(u);
      const out: Outcome = trip ? await actOnInvite(trip, u) : { kind: "welcome", tripId: null, joined: false };
      if (out.kind === "welcome") {
        // No "You're in" screen in between: straight to the trip they joined, or Home.
        finishOnboarding(out.tripId ? { name: "trip", tripId: out.tripId, tab: "itinerary" } : { name: "hub" });
        toast(out.joined && trip ? `You've joined ${trip.name}` : `Welcome to Orbit, ${u.name.split(/\s+/)[0]}!`);
      } else setOutcome(out);
    } catch (err) {
      toast((err as Error).message);
      setOutcome(null);
    }
  }

  return (
    <section className={page}>
      <form onSubmit={submit} className="flex-1 flex flex-col justify-between gap-5 animate-fade-up">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => auth().signOut()}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                <path d="m15 18-6-6 6-6" />
              </svg>
              <span>Back</span>
            </button>
            <span className="text-xs font-extrabold uppercase tracking-wider text-orbit-600 dark:text-orbit-400 bg-orbit-50 dark:bg-orbit-500/15 px-2.5 py-1 rounded-full">Step 2 of 2</span>
          </div>

          <div className="text-center space-y-2.5 pt-1">
            <div className="w-16 h-16 rounded-full bg-linear-to-br from-orbit-600 to-orbit-800 text-white text-xl font-extrabold flex items-center justify-center mx-auto shadow-lg shadow-orbit-600/25 ring-4 ring-white dark:ring-slate-900">
              {name.trim() ? initialOf(name) : "?"}
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Confirm your trip profile</h2>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{user.email ?? "Profile on this device"}</p>
            </div>
          </div>

          {trip && <InviteCard invite={invite} />}

          <div className={cn(card, "p-4 space-y-4")}>
            <div>
              <label htmlFor="prof-name" className="block text-xs font-extrabold text-slate-800 dark:text-slate-200 mb-1.5">
                Display name
              </label>
              <input
                id="prof-name"
                required
                maxLength={30}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="nickname"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-base md:text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-orbit-500"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">Shown on shared expenses, photo uploads, and itineraries.</p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="prof-upi" className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  UPI ID
                </label>
                <span className="text-xs font-bold text-slate-400">Optional</span>
              </div>
              <input
                id="prof-upi"
                value={upi}
                onChange={(e) => setUpi(e.target.value)}
                placeholder="e.g., yourname@upi"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="email"
                aria-invalid={!!upiError}
                className={cn(
                  "w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border text-base md:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none",
                  upiError ? "border-rose-300 focus:border-rose-500" : "border-slate-200 dark:border-slate-700 focus:border-orbit-500",
                )}
              />
              <p className={cn("text-xs mt-1.5", upiError ? "text-rose-600 font-semibold" : "text-slate-500 dark:text-slate-400")}>
                {upiError ?? "Optional — makes 1-tap UPI settlements faster in Group Expenses."}
              </p>
            </div>
          </div>
        </div>

        <div className="pt-2 space-y-2.5">
          <button type="submit" disabled={saving || !name.trim() || !!upiError} className={primaryCta}>
            {saving ? "Saving…" : cta}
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
          <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto animate-pop">
            <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" aria-hidden>
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Welcome, {user.name}! You&apos;re in.</h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {outcome.joined && trip ? `You've joined ${trip.name}. Its plans, photos and expenses are ready.` : "Your Orbit profile is ready — trips you open work offline."}
            </p>
          </div>

          {trip ? (
            <div className={cn(card, "p-4 text-left flex items-center gap-3.5")}>
              <TripBadge trip={trip} />
              <div className="flex-1 min-w-0">
                <span className="inline-block text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">{pill}</span>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate mt-1">{trip.name}</h3>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{fmtTripRange(trip)} · Saved offline</p>
              </div>
            </div>
          ) : (
            myTrips !== null && (
              <div className={cn(card, "p-4 text-left")}>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">No trips yet</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Create your first trip, or join one with an invite code.</p>
              </div>
            )
          )}
        </div>

        <div className="space-y-2.5">
          {outcome.joined && trip ? (
            <>
              <button type="button" onClick={() => finishOnboarding({ name: "trip", tripId: trip.id, tab: "itinerary" })} className={primaryCta}>
                Open {trip.name}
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
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">This trip no longer exists</h2>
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
                ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                : declined
                  ? "bg-slate-200 dark:bg-slate-800 text-slate-500"
                  : "bg-gold-100 dark:bg-amber-500/20 text-gold-800 dark:text-amber-400",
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
                "inline-block px-2.5 py-0.5 rounded-full border text-xs font-extrabold",
                approved
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30"
                  : declined
                    ? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    : "bg-gold-50 dark:bg-amber-500/15 text-gold-800 dark:text-amber-300 border-gold-200 dark:border-amber-500/30",
              )}
            >
              {approved ? `Approved by ${admin}` : declined ? "Not approved" : "Waiting for admin approval"}
            </span>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white pt-1">{approved ? "You're approved" : declined ? "Request not approved" : "Access requested"}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed px-2">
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
                  We&apos;ve asked <strong>{admin}</strong> (Trip Admin) to let you into <strong>{trip.name}</strong>. This screen updates as soon as they decide.
                </>
              )}
            </p>
          </div>

          <div className={cn(card, "p-4 text-left space-y-3")}>
            <div className="flex items-center gap-3">
              <TripBadge trip={trip} />
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{trip.name}</h3>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {fmtTripRange(trip)} · Admin: {admin}
                </p>
              </div>
            </div>
            <div className="rounded-2xl p-3 bg-slate-50 dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800 flex items-start gap-2">
              <Icon name={approved ? "cloudCheck" : "shield"} className="w-4 h-4 mt-px shrink-0 text-muted" strokeWidth={2} />
              <p className={cn("text-xs leading-snug", approved ? "text-emerald-700 dark:text-emerald-300 font-semibold" : "text-slate-600 dark:text-slate-300")}>
                {approved ? "Offline route & documents are ready on your device." : "Only approved members can view itineraries, photos, and expenses."}
              </p>
            </div>
          </div>
          {pending && auth().provider === "device" && (
            <p className="text-xs text-slate-400 leading-relaxed px-3">v0 tip: on this device, sign in as {admin} and approve from the trip&apos;s Settings → Join requests.</p>
          )}
        </div>

        <div className="space-y-2.5">
          {approved && (
            <button type="button" onClick={() => finishOnboarding({ name: "trip", tripId: trip.id, tab: "itinerary" })} className={primaryCta}>
              Open {trip.name}
            </button>
          )}
          <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={approved ? secondaryCta : declined ? primaryCta : secondaryCta}>
            Go to Home
          </button>
          {pending && (
            <button type="button" onClick={withdraw} className="w-full py-2 text-xs font-bold text-slate-400 hover:text-rose-600">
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
  const link = "font-bold text-ink underline underline-offset-2";
  const target = isNative() ? undefined : "_blank";
  return (
    <p className="t-caption font-medium text-center text-muted leading-relaxed px-4">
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
  // In the page flow (not fixed positions), so larger text makes the cards taller instead of overlapping the headline.
  const card = "relative bg-card rounded-2xl shadow-[0_8px_24px_rgba(17,24,39,0.10)] p-4";
  return (
    <div className="flex flex-col pb-1" aria-hidden>
      <div className={cn(card, "mr-7 -rotate-2")}>
        <div className="flex justify-between t-eyebrow text-muted">
          <span>Day 2 · Goa</span>
          <span>Sun</span>
        </div>
        {[
          ["09:30", "Beach shack brunch"],
          ["13:00", "Chapora Fort ride"],
          ["18:15", "Vagator sunset"],
        ].map(([t, p], i) => (
          <div key={t} className="flex items-center gap-3 mt-3">
            <span className="w-11 t-label font-bold text-muted">{t}</span>
            <span className={cn("w-2.5 h-2.5 rounded-full", i === 1 ? "bg-gold-400" : "bg-orbit-700")} />
            <span className="t-body font-extrabold text-ink">{p}</span>
          </div>
        ))}
      </div>
      <div className={cn(card, "ml-9 -mt-3 rotate-2 space-y-2")}>
        <div className="grid grid-cols-4 gap-1.5">
          {["#2c4f86", "#c9a54a", "#6a87bd", "#e7d3a1"].map((c) => (
            <div key={c} className="h-12 rounded-lg" style={{ background: c }} />
          ))}
        </div>
        <p className="t-label font-medium text-muted">128 photos · sorted by day</p>
      </div>
      <div className={cn(card, "ml-2 mr-11 -mt-4 -rotate-1 flex items-center gap-3")}>
        <span className="w-9 h-9 rounded-full bg-gold-400 text-ongold t-body font-extrabold flex items-center justify-center shrink-0">A</span>
        <span className="flex-1 min-w-0">
          <span className="block t-body font-extrabold text-ink">Asha paid for fuel</span>
          <span className="block t-label font-medium text-muted">You owe ₹800</span>
        </span>
        <span className="t-label font-extrabold text-orbit-600">Pay</span>
      </div>
    </div>
  );
}

/** Type an invite code before signing in: it opens the same join screen an invite link does. */
function CodeSheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  return (
    <Sheet open onClose={onClose} title="Join a trip">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (clean.length < 3) return;
          onClose();
          navigate({ name: "join", code: clean });
        }}
        className="space-y-4"
      >
        <p className="t-label font-medium text-muted -mt-2">Ask whoever made the trip for its code. You&apos;ll sign in next.</p>
        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="e.g. GOA4K2"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={20}
          aria-label="Invite code"
          className="w-full min-h-12 px-4 rounded-xl border-[1.5px] border-line bg-card text-lg font-extrabold tracking-[0.2em] uppercase text-ink outline-none focus:border-orbit-600"
        />
        <button type="submit" disabled={clean.length < 3} className="w-full min-h-12 rounded-xl bg-orbit-600 text-white t-body font-extrabold disabled:opacity-40">
          Continue
        </button>
      </form>
    </Sheet>
  );
}

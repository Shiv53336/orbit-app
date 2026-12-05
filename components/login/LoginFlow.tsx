"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { auth } from "@/lib/auth";
import { fmtTripRange, sortTripsByPhase, tripPhase } from "@/lib/dates";
import { useInviteTrip, useMyTrips, useNow, useOnline, useTrip, type InviteState } from "@/lib/hooks";
import { setOutcome, useOutcome, type Outcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { navigate, type Route } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { isValidUpi, normalizeUpi } from "@/lib/upi";
import { initialOf } from "../ui/Avatar";
import { GoogleG, OrbitLogo } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AccountSheet } from "./AccountSheet";
import { adminName, card, InviteCard, isApprovalOnly, page, primaryCta, secondaryCta, TripBadge } from "./parts";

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

  if (user && outcome?.kind === "welcome") return <WelcomeStep user={user} outcome={outcome} />;
  if (user && outcome?.kind === "requested") return <RequestedStep user={user} tripId={outcome.tripId} />;
  if (user && (!user.profileCompletedAt || outcome?.kind === "pending")) {
    return <ProfileStep key={user.id} user={user} invite={invite} saving={outcome?.kind === "pending"} />;
  }
  return <LoginStep invite={invite} inviteCode={inviteCode} />;
}

// ---------------------------------------------------------------------------
// State 1: login
// ---------------------------------------------------------------------------

const HIGHLIGHTS: { title: string; body: string; tone: string; icon: ReactNode }[] = [
  {
    title: "Isolated Trip Spaces",
    body: "Each group trip stays strictly separate—only invited members see your plans.",
    tone: "bg-orbit-50 dark:bg-orbit-500/15 text-orbit-600 dark:text-orbit-400",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    title: "Offline Route, Vault & Expenses",
    body: "Your route, darshan tickets, and split logging keep working with zero highway signal.",
    tone: "bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden>
        <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
        <line x1="8" y1="2" x2="8" y2="18" />
        <line x1="16" y1="6" x2="16" y2="22" />
      </svg>
    ),
  },
  {
    title: "Smart Photo Hub",
    body: "Auto-sorted by day & stop, shrunk on your phone to save data—no more messy WhatsApp photo dumps.",
    tone: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <polyline points="21 15 16 10 5 21" />
      </svg>
    ),
  },
];

function LoginStep({ invite, inviteCode }: { invite: InviteState; inviteCode: string | null }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const svc = auth();
  const blocked = svc.requiresNetwork && !online;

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
      <div className="flex-1 flex flex-col justify-between gap-5 animate-fade-up">
        <div className="space-y-5">
          <div className="flex flex-col items-center text-center pt-3 space-y-2.5">
            <OrbitLogo />
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">Orbit</h1>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">Private group trips. Offline-ready.</p>
            </div>
          </div>

          <InviteCard invite={invite} />

          <div className={cn(card, "p-4 space-y-3.5 shadow-xs")}>
            {HIGHLIGHTS.map((h) => (
              <div key={h.title} className="flex items-start gap-3">
                <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", h.tone)}>{h.icon}</div>
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900 dark:text-white">{h.title}</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">{h.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 pt-2">
          {blocked && (
            <div className="rounded-2xl p-3 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-start gap-2.5 animate-fade-up">
              <svg className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden>
                <line x1="2" y1="2" x2="22" y2="22" />
                <path d="M8.5 16.5a5 5 0 0 1 7 0" />
                <line x1="12" y1="20" x2="12.01" y2="20" />
              </svg>
              <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 leading-snug">You&apos;re offline. Sign in once with internet to cache your trips locally.</p>
            </div>
          )}

          <button
            type="button"
            disabled={blocked || busy}
            onClick={continueWithGoogle}
            className={cn(
              "w-full py-3.5 px-4 rounded-2xl text-sm flex items-center justify-center gap-3 transition",
              blocked || busy
                ? "bg-well border border-line text-muted font-bold cursor-not-allowed"
                : "bg-card hover:bg-well active:scale-[0.98] border border-line shadow-md shadow-stone-900/5 text-ink font-extrabold",
            )}
          >
            {busy ? (
              <span className="w-5 h-5 rounded-full border-2 border-orbit-200 border-t-orbit-600 animate-spin shrink-0" />
            ) : (
              <GoogleG className={cn("w-5 h-5 shrink-0", blocked && "opacity-40")} />
            )}
            <span>{blocked ? "Retry when online" : busy ? "Signing in…" : "Continue with Google"}</span>
          </button>

          <p className="text-[10px] text-center text-slate-400 dark:text-slate-500 leading-relaxed px-4">Your trips stay strictly private to invited members. No ads, no public feed.</p>
        </div>
      </div>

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
  const upiError = upi.trim() && !isValidUpi(upi) ? "Use the format name@bank, e.g. shiv@okhdfcbank" : null;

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
      setOutcome(trip ? await actOnInvite(trip, u) : { kind: "welcome", tripId: null, joined: false });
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
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                <path d="m15 18-6-6 6-6" />
              </svg>
              <span>Back</span>
            </button>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-orbit-600 dark:text-orbit-400 bg-orbit-50 dark:bg-orbit-500/15 px-2.5 py-1 rounded-full">Step 2 of 2</span>
          </div>

          <div className="text-center space-y-2.5 pt-1">
            <div className="w-16 h-16 rounded-full bg-linear-to-br from-orbit-600 to-orbit-800 text-white text-xl font-extrabold flex items-center justify-center mx-auto shadow-lg shadow-orbit-600/25 ring-4 ring-white dark:ring-slate-900">
              {name.trim() ? initialOf(name) : "?"}
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Confirm your trip profile</h2>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{user.email ?? "Profile on this device"}</p>
            </div>
          </div>

          {trip && <InviteCard invite={invite} />}

          <div className={cn(card, "p-4 space-y-4")}>
            <div>
              <label htmlFor="prof-name" className="block text-xs font-extrabold text-slate-800 dark:text-slate-200 mb-1.5">
                Display Name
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
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5">Shown on shared expenses, photo uploads, and itineraries.</p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="prof-upi" className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  UPI ID
                </label>
                <span className="text-[10px] font-bold text-slate-400">Optional</span>
              </div>
              <input
                id="prof-upi"
                value={upi}
                onChange={(e) => setUpi(e.target.value)}
                placeholder="e.g., shiv@okhdfcbank"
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
              <p className={cn("text-[10px] mt-1.5", upiError ? "text-rose-600 font-semibold" : "text-slate-500 dark:text-slate-400")}>
                {upiError ?? "Optional — makes 1-tap UPI settlements faster in Group Expenses."}
              </p>
            </div>
          </div>
        </div>

        <div className="pt-2">
          <button type="submit" disabled={saving || !name.trim() || !!upiError} className={primaryCta}>
            {saving ? "Saving…" : cta}
          </button>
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
  const pill = !phase ? null : phase.phase === "live" ? "Active Orbit" : phase.phase === "upcoming" ? "Next Orbit" : "Recent Orbit";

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
                <span className="inline-block text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">{pill}</span>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate mt-1">{trip.name}</h3>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{fmtTripRange(trip)} • Offline Ready</p>
              </div>
            </div>
          ) : (
            myTrips !== null && (
              <div className={cn(card, "p-4 text-left")}>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">No orbits yet</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Create your first trip in the hub, or join one with an invite code.</p>
              </div>
            )
          )}
        </div>

        <div className="space-y-2.5">
          {outcome.joined && trip ? (
            <>
              <button type="button" onClick={() => finishOnboarding({ name: "trip", tripId: trip.id, tab: "itinerary" })} className={primaryCta}>
                Open {trip.name} →
              </button>
              <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={secondaryCta}>
                Go to My Orbits Hub
              </button>
            </>
          ) : (
            <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={primaryCta}>
              Enter My Orbits Hub →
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
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">This orbit no longer exists</h2>
          <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={primaryCta}>
            Go to My Orbits Hub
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
                  : "bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400",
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
                "inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold",
                approved
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30"
                  : declined
                    ? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30",
              )}
            >
              {approved ? `Approved by ${admin} ✓` : declined ? "Not approved" : "Pending Admin Approval"}
            </span>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white pt-1">{approved ? "You're Approved!" : declined ? "Request Not Approved" : "Access Requested"}</h2>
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
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {fmtTripRange(trip)} • Admin: {admin}
                </p>
              </div>
            </div>
            <div className="rounded-2xl p-3 bg-slate-50 dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800 flex items-start gap-2">
              <span className="text-xs mt-0.5" aria-hidden>
                {approved ? "✨" : "🛡️"}
              </span>
              <p className={cn("text-[11px] leading-snug", approved ? "text-emerald-700 dark:text-emerald-300 font-semibold" : "text-slate-600 dark:text-slate-300")}>
                {approved ? "Offline route & documents are ready on your device." : "Only approved members can view itineraries, photos, and expenses."}
              </p>
            </div>
          </div>
          {pending && auth().provider === "device" && (
            <p className="text-[10px] text-slate-400 leading-relaxed px-3">v0 tip: on this device, sign in as {admin} and approve from the trip&apos;s Settings → Join requests.</p>
          )}
        </div>

        <div className="space-y-2.5">
          {approved && (
            <button type="button" onClick={() => finishOnboarding({ name: "trip", tripId: trip.id, tab: "itinerary" })} className={primaryCta}>
              Open {trip.name} →
            </button>
          )}
          <button type="button" onClick={() => finishOnboarding({ name: "hub" })} className={approved ? secondaryCta : declined ? primaryCta : secondaryCta}>
            Go to My Orbits Hub
          </button>
          {pending && (
            <button type="button" onClick={withdraw} className="w-full py-2 text-[11px] font-bold text-slate-400 hover:text-rose-600">
              Withdraw request
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

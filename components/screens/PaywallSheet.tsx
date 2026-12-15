"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { unlockTrip } from "@/lib/billing";
import { isNative } from "@/lib/native";
import type { ProFeature } from "@/lib/paywall";
import { FREE_AI_IMPORTS_PER_TRIP, isProActive, type Entitlement } from "@/lib/plans";
import { buy, loadPrices, PurchaseCancelled, restorePurchases, type PlanPrices, type PurchaseKind } from "@/lib/purchases";
import type { AppUser } from "@/lib/types";
import { IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { RollingNumber } from "../ui/SlidingTabs";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PassReceipt } from "./PassReceipt";
import { formatLike, readPrice, yearlySaving } from "./priceText";

/**
 * The paywall. Two reasons to open it:
 *   - "new-trip": the free first trip is used and there's no Trip Pass left
 *   - "unlock":   someone tapped a Pro feature in a free trip (tripId)
 * Prices come from Google Play in the person's currency; the shown ones are fallbacks for India.
 * After a purchase the server counted, a ticket-style receipt shows; Done hands back (onDone).
 */

const PRO_FEATURES = ["Unlimited AI import of PDFs and screenshots", "AI help when you're running late", "Trip video in full HD, without the Orbit mark"];

const FALLBACK: PlanPrices = { pass: "₹99", monthly: "₹149", yearly: "₹799", yearlyTrial: true };

type Period = "monthly" | "yearly";

const FREE_PLAN_LINE = "This trip is on the free plan. A Trip Pass or Orbit Pro gives it every feature, for everyone in it.";

function copyFor(reason: "new-trip" | "unlock", feature?: ProFeature): { title: string; line: string } {
  if (reason === "new-trip") return { title: "Your free trip is used", line: "Every new trip after your first needs a Trip Pass or Orbit Pro. Trips you join stay free." };
  if (feature === "ai_import")
    return { title: "Your free imports are used", line: `Each free trip gets ${FREE_AI_IMPORTS_PER_TRIP} AI imports. A Trip Pass or Orbit Pro removes the limit, for everyone in the trip.` };
  if (feature === "late_ai") return { title: "Unlock AI help when you're late", line: FREE_PLAN_LINE };
  if (feature === "video_hd") return { title: "Unlock the full HD trip video", line: FREE_PLAN_LINE };
  return { title: "Unlock this trip", line: FREE_PLAN_LINE };
}

/** Gold globe in an open gold orbit with a white moon, for the navy top */
function OrbitArt() {
  return (
    <svg viewBox="0 0 200 200" aria-hidden className="pointer-events-none absolute -right-14 -top-10 w-[230px] art-float">
      <defs>
        <radialGradient id="pw-globe" cx=".38" cy=".35">
          <stop offset="0" stopColor="#fbe7b0" />
          <stop offset=".6" stopColor="#e9c46a" />
          <stop offset="1" stopColor="#b8892c" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="46" fill="url(#pw-globe)" />
      <path d="M100 54a46 46 0 0 0 0 92M56 86h88M56 114h88M100 54c-20 14-20 78 0 92" stroke="#14213d" strokeWidth="3" fill="none" opacity=".45" />
      <path d="M28 130c18 40 150 18 158-62" stroke="#e9c46a" strokeWidth="7" fill="none" strokeLinecap="round" />
      <circle cx="182" cy="58" r="11" fill="#fff" />
    </svg>
  );
}

function reducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function Tick({ className }: { className?: string }) {
  return (
    <span className={cn("w-5 h-5 rounded-full bg-success-tint text-success flex items-center justify-center shrink-0", className)} aria-hidden>
      <Icon name="check" className="w-3 h-3" strokeWidth={3.4} />
    </span>
  );
}

export function PaywallSheet({
  user,
  reason,
  tripId,
  tripName,
  feature,
  entitlement,
  onClose,
  onDone,
}: {
  user: AppUser;
  reason: "new-trip" | "unlock";
  tripId?: string;
  /** For the receipt: "Trip Pass for <trip>" */
  tripName?: string;
  /** Which Pro feature opened it (unlock), for the headline */
  feature?: ProFeature;
  entitlement: Entitlement | null;
  onClose: () => void;
  /** After a purchase the server counted (and, for "unlock", the trip unlocked) */
  onDone: () => void;
}) {
  const [prices, setPrices] = useState<PlanPrices | null>(null);
  const [period, setPeriod] = useState<Period>("yearly");
  const [passPicked, setPassPicked] = useState(false);
  const pick: PurchaseKind = passPicked ? "pass" : period;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** A purchase went through: the button ticks, then the receipt shows */
  const [paid, setPaid] = useState<{ kind: PurchaseKind; at: number } | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const native = isNative();
  const credits = Math.max(0, entitlement?.passCredits ?? 0);
  const pro = isProActive(entitlement);

  useEffect(() => {
    track("paywall_shown", { reason });
    let alive = true;
    void loadPrices().then((p) => alive && setPrices(p));
    return () => {
      alive = false;
    };
  }, [reason]);

  useEffect(() => {
    if (!paid) return;
    const t = setTimeout(() => setShowReceipt(true), reducedMotion() ? 0 : 750);
    return () => clearTimeout(t);
  }, [paid]);

  const shown = { ...FALLBACK, ...Object.fromEntries(Object.entries(prices ?? {}).filter(([, v]) => v !== null)) } as PlanPrices;
  const monthlyP = readPrice(shown.monthly);
  const yearlyP = readPrice(shown.yearly);
  const save = yearlySaving(monthlyP, yearlyP);
  const currentText = (period === "yearly" ? shown.yearly : shown.monthly) ?? "";
  const current = period === "yearly" ? yearlyP : monthlyP;
  const twelve = monthlyP && save !== null ? formatLike(monthlyP, monthlyP.value * 12) : null;

  /** Unlocks the trip when the paywall was opened from one */
  async function applyToTrip() {
    if (reason === "unlock" && tripId) {
      await unlockTrip(tripId);
      track("trip_unlocked", { via: pro ? "pro" : "pass" });
      toast("This trip has every feature now");
    }
  }

  async function purchase() {
    const kind = pick;
    setBusy("buy");
    setError(null);
    try {
      await buy(kind, user.id);
      toast(kind === "pass" ? "Trip Pass added" : "Welcome to Orbit Pro");
      await applyToTrip();
      setPaid({ kind, at: Date.now() });
    } catch (e) {
      if (!(e instanceof PurchaseCancelled)) setError((e as Error).message || "The purchase didn't go through");
    } finally {
      setBusy(null);
    }
  }

  async function useWhatIHave() {
    setBusy("use");
    setError(null);
    try {
      await applyToTrip();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    setBusy("restore");
    try {
      await restorePurchases();
      toast("Checked Google Play for your purchases");
    } finally {
      setBusy(null);
    }
  }

  const canUseExisting = reason === "unlock" && (pro || credits > 0);
  const copy = copyFor(reason, feature);

  if (paid && showReceipt) {
    return (
      <Sheet
        open
        onClose={onDone}
        label="Payment successful"
        footer={
          <button type="button" onClick={onDone} className="w-full min-h-[52px] rounded-2xl bg-gold-400 hover:bg-gold-500 text-ongold t-body font-bold press">
            Done
          </button>
        }
      >
        <PassReceipt kind={paid.kind} prices={shown} tripName={tripName} reason={reason} at={paid.at} />
      </Sheet>
    );
  }

  const ctaLabel = canUseExisting
    ? busy === "use"
      ? "Unlocking…"
      : pro
        ? "Unlock with Pro"
        : `Use a Trip Pass (${credits} left)`
    : busy === "buy"
      ? "Waiting for Google Play…"
      : paid
        ? paid.kind === "pass"
          ? "Pass ready"
          : "You're in"
        : pick === "pass"
          ? `Buy Trip Pass for ${shown.pass}`
          : pick === "yearly"
            ? shown.yearlyTrial
              ? "Start 7-day free trial"
              : `Get Pro for ${shown.yearly} a year`
            : `Get Pro for ${shown.monthly} a month`;

  const working = busy === "buy" || busy === "use";
  const locked = !!busy || !!paid;
  const close = locked ? () => undefined : onClose;

  return (
    <Sheet
      open
      onClose={close}
      label={copy.title}
      footer={
        <button
          type="button"
          onClick={canUseExisting ? useWhatIHave : purchase}
          disabled={locked || (!canUseExisting && !native)}
          aria-busy={working || undefined}
          className={cn("w-full min-h-[52px] rounded-2xl bg-gold-400 hover:bg-gold-500 text-ongold t-body font-bold press flex items-center justify-center gap-2", !paid && "disabled:opacity-45")}
        >
          {working && <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden />}
          {paid && (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
              <path pathLength={1} d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.45s" }} />
            </svg>
          )}
          <span aria-live="polite">{ctaLabel}</span>
        </button>
      }
    >
      <div className="-mt-1">
        <div className="relative overflow-hidden rounded-[26px] bg-hero px-5 pt-3 pb-16 text-white">
          <OrbitArt />
          <IconButton icon="x" label="Close" tone="onDark" onClick={close} disabled={locked} className="relative -ml-1.5" />
          <h2 className="relative mt-4 t-hero text-white max-w-[15ch]">{copy.title}</h2>
          <p className="relative mt-2 t-label text-hero-muted max-w-[32ch]">{copy.line}</p>
        </div>

        <div className="relative -mt-12 mx-1.5 space-y-3">
          {!canUseExisting ? (
            <>
              <div
                role="group"
                aria-label="Orbit Pro"
                onClick={(e) => !(e.target as HTMLElement).closest("button") && setPassPicked(false)}
                className={cn("rounded-[28px] bg-card p-4 shadow-deep ring-[2.5px] transition-shadow duration-200", passPicked ? "ring-transparent" : "ring-orbit-600")}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="t-title text-ink">Orbit Pro</h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-orbit-50 text-orbit-700 t-label font-semibold">Unlimited trips</span>
                </div>

                <div role="group" aria-label="Billing period" className="relative grid grid-cols-2 rounded-[14px] bg-well p-1">
                  <span
                    aria-hidden
                    className="slide-pill absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-[10px] bg-card shadow-lift"
                    style={{ transform: period === "yearly" ? "translateX(100%)" : "none" }}
                  />
                  {(["monthly", "yearly"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={period === p}
                      onClick={() => {
                        setPeriod(p);
                        setPassPicked(false);
                      }}
                      className={cn("relative z-[1] min-h-11 flex items-center justify-center gap-1.5 t-body font-bold transition-colors duration-200", period === p ? "text-orbit-700" : "text-muted")}
                    >
                      {p === "monthly" ? "Monthly" : "Yearly"}
                      {p === "yearly" && save !== null && (
                        <span key={period} className={cn("px-1.5 rounded-md bg-gold-400 text-ongold t-label font-bold", period === "yearly" && "animate-pop")}>
                          Save {save}%
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="mt-4 flex items-end justify-between gap-3">
                  <p className="flex items-baseline gap-1.5 min-w-0" aria-live="polite">
                    {current ? (
                      <RollingNumber value={current.value} format={(n) => (Math.abs(n - current.value) < 0.005 ? currentText : formatLike(current, n))} className="t-hero text-ink" />
                    ) : (
                      <span key={period} className="t-hero text-ink tabular-nums animate-fade-up">
                        {currentText}
                      </span>
                    )}
                    <span className="t-label font-semibold text-muted">{period === "yearly" ? "a year" : "a month"}</span>
                  </p>
                  {twelve && (
                    <s className={cn("t-label text-muted tabular-nums pb-1.5", period !== "yearly" && "invisible")} aria-label={`${twelve} for 12 months`}>
                      {twelve}
                    </s>
                  )}
                </div>
                <p className="t-label font-semibold text-success min-h-[1.125rem]">
                  {period === "yearly" ? (shown.yearlyTrial ? "7 days free, then billed yearly" : "Billed yearly. Cancel any time in Google Play.") : "Cancel any time in Google Play."}
                </p>

                <ul className="mt-3.5 space-y-2.5">
                  {[...PRO_FEATURES, "Every new trip, for everyone in it"].map((f) => (
                    <li key={f} className="flex items-start gap-2.5 t-body font-semibold text-ink">
                      <Tick className="mt-px" />
                      {f}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 t-label text-muted">Planning, invites, expenses, photos and the vault stay free on every trip.</p>
              </div>

              <button
                type="button"
                onClick={() => setPassPicked((v) => !v)}
                aria-pressed={passPicked}
                className={cn(
                  "w-full min-h-[76px] rounded-[22px] border border-gold-200 bg-gold-50 p-3.5 pr-4 flex items-center gap-3 text-left shadow-lift ring-[2.5px] transition-shadow duration-200 press",
                  passPicked ? "ring-orbit-600" : "ring-transparent",
                )}
              >
                <span className="w-12 h-12 rounded-2xl bg-gold-100 text-gold-800 flex items-center justify-center shrink-0" aria-hidden>
                  <Icon name="ticket" className="w-6 h-6" strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block t-body font-bold text-ink">Just this trip</b>
                  <span className="block t-label text-muted">Trip Pass: one trip, every feature, for the whole group. Yours to keep.</span>
                </span>
                <span className="t-title font-extrabold text-ink tabular-nums shrink-0">{shown.pass}</span>
              </button>

              {!native && <p className="t-label font-semibold text-muted text-center">Purchases work in the Orbit app from Google Play.</p>}
            </>
          ) : (
            <div className="rounded-[28px] bg-card p-4 shadow-deep space-y-3">
              <div className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-2xl bg-gold-50 text-gold-800 flex items-center justify-center shrink-0" aria-hidden>
                  <Icon name={pro ? "star" : "ticket"} className="w-6 h-6" strokeWidth={2} />
                </span>
                <span className="min-w-0">
                  <b className="block t-body font-bold text-ink">{pro ? "You have Orbit Pro" : `You have ${credits} Trip Pass${credits === 1 ? "" : "es"}`}</b>
                  <span className="block t-label text-muted">{pro ? "Unlock this trip with it, at no extra cost." : "Use one on this trip. It gets every feature, for everyone in it."}</span>
                </span>
              </div>
              <ul className="space-y-2">
                {PRO_FEATURES.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 t-label font-semibold text-ink">
                    <Tick />
                    {f}
                  </li>
                ))}
              </ul>
              <p className="t-label text-muted">Planning, invites, expenses, photos and the vault stay free on every trip.</p>
            </div>
          )}

          {error && (
            <p role="alert" className="t-label font-semibold text-danger">
              {error}
            </p>
          )}

          {native && !canUseExisting && (
            <button type="button" onClick={restore} disabled={locked} className="w-full min-h-11 t-label font-semibold text-orbit-700 disabled:opacity-45">
              {busy === "restore" ? "Checking…" : "Restore purchases"}
            </button>
          )}
          <p className="t-label text-muted text-center pb-1">Paid through Google Play. Subscriptions renew until you cancel them in Google Play.</p>
        </div>
      </div>
    </Sheet>
  );
}

"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { unlockTrip } from "@/lib/billing";
import { isNative } from "@/lib/native";
import { isProActive, type Entitlement } from "@/lib/plans";
import { buy, loadPrices, PurchaseCancelled, restorePurchases, type PlanPrices, type PurchaseKind } from "@/lib/purchases";
import type { AppUser } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";

/**
 * The paywall. Two reasons to open it:
 *   - "new-trip": the free first trip is used and there's no Trip Pass left
 *   - "unlock":   someone tapped a Pro feature in a free trip (tripId)
 * Prices come from Google Play in the person's currency; the shown ones are fallbacks for India.
 */

const PRO_FEATURES = ["Unlimited AI import of PDFs and screenshots", "AI help when you're running late", "Trip video in full HD, without the Orbit mark"];

const FALLBACK: PlanPrices = { pass: "₹99", monthly: "₹149", yearly: "₹799", yearlyTrial: true };

export function PaywallSheet({
  user,
  reason,
  tripId,
  entitlement,
  onClose,
  onDone,
}: {
  user: AppUser;
  reason: "new-trip" | "unlock";
  tripId?: string;
  entitlement: Entitlement | null;
  onClose: () => void;
  /** After a purchase the server counted (and, for "unlock", the trip unlocked) */
  onDone: () => void;
}) {
  const [prices, setPrices] = useState<PlanPrices | null>(null);
  const [pick, setPick] = useState<PurchaseKind>("yearly");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const shown = { ...FALLBACK, ...Object.fromEntries(Object.entries(prices ?? {}).filter(([, v]) => v !== null)) } as PlanPrices;

  async function finish() {
    if (reason === "unlock" && tripId) {
      await unlockTrip(tripId);
      track("trip_unlocked", { via: pro ? "pro" : "pass" });
      toast("This trip has every feature now");
    }
    onDone();
  }

  async function purchase() {
    setBusy("buy");
    setError(null);
    try {
      await buy(pick, user.id);
      toast(pick === "pass" ? "Trip Pass added" : "Welcome to Orbit Pro");
      await finish();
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
      await finish();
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

  const option = (kind: PurchaseKind, title: string, price: string | null, note: string, badge?: string) => (
    <button
      type="button"
      key={kind}
      onClick={() => setPick(kind)}
      aria-pressed={pick === kind}
      className={cn("w-full text-left rounded-2xl border p-4 transition", pick === kind ? "border-orbit-600 bg-orbit-50 ring-2 ring-orbit-600/20" : "border-line bg-card")}
    >
      <span className="flex items-center justify-between gap-3">
        <span className="t-body font-bold text-ink">{title}</span>
        <span className="t-body font-extrabold text-ink">{price}</span>
      </span>
      <span className="mt-1 flex items-center justify-between gap-3">
        <span className="t-caption text-muted">{note}</span>
        {badge && <span className="shrink-0 px-2 py-0.5 rounded-full bg-gold-400 text-ongold t-eyebrow">{badge}</span>}
      </span>
    </button>
  );

  const canUseExisting = reason === "unlock" && (pro || credits > 0);

  return (
    <Sheet
      open
      onClose={busy ? () => undefined : onClose}
      title={reason === "new-trip" ? "Your free trip is used" : "Unlock this trip"}
      footer={
        canUseExisting ? (
          <button type="button" onClick={useWhatIHave} disabled={!!busy} className="w-full min-h-[52px] rounded-2xl bg-orbit-600 text-white t-body font-bold disabled:opacity-45">
            {busy === "use" ? "Unlocking…" : pro ? "Unlock with Pro" : `Use a Trip Pass (${credits} left)`}
          </button>
        ) : (
          <button type="button" onClick={purchase} disabled={!!busy || !native} className="w-full min-h-[52px] rounded-2xl bg-orbit-600 text-white t-body font-bold disabled:opacity-45">
            {busy === "buy" ? "Waiting for Google Play…" : pick === "pass" ? `Buy a Trip Pass · ${shown.pass}` : pick === "yearly" && shown.yearlyTrial ? "Start 7-day free trial" : "Continue with Google Play"}
          </button>
        )
      }
    >
      <div className="space-y-4">
        <p className="t-label font-medium text-muted -mt-2">
          {reason === "new-trip"
            ? "Every new trip after your first needs a Trip Pass or Orbit Pro. Trips you join stay free."
            : "This trip is on the free plan. A Trip Pass or Orbit Pro gives it every feature, for everyone in it."}
        </p>

        {!canUseExisting && (
          <>
            <div className="space-y-2.5">
              {option("pass", "Trip Pass", shown.pass, "One trip, with every feature, for the whole group. Yours to keep.")}
              {option("yearly", "Orbit Pro yearly", shown.yearly, shown.yearlyTrial ? "Unlimited trips. 7 days free, then billed yearly." : "Unlimited trips, billed yearly.", "Best value")}
              {option("monthly", "Orbit Pro monthly", shown.monthly, "Unlimited trips. Cancel any time in Google Play.")}
            </div>
            {!native && <p className="t-caption font-semibold text-muted">Purchases work in the Orbit app from Google Play.</p>}
          </>
        )}

        <div className="rounded-2xl border border-line bg-well p-4 space-y-2">
          <p className="t-eyebrow text-muted">Pro features</p>
          <ul className="space-y-1.5">
            {PRO_FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2 t-caption text-ink">
                <Icon name="check" className="w-4 h-4 mt-0.5 text-orbit-600 shrink-0" strokeWidth={2.4} />
                {f}
              </li>
            ))}
          </ul>
          <p className="t-caption text-muted">Planning, invites, expenses, photos and the vault stay free on every trip.</p>
        </div>

        {error && <p className="t-caption font-semibold text-danger">{error}</p>}

        {native && !canUseExisting && (
          <button type="button" onClick={restore} disabled={!!busy} className="w-full t-caption font-semibold text-orbit-700 py-2 disabled:opacity-45">
            {busy === "restore" ? "Checking…" : "Restore purchases"}
          </button>
        )}
        <p className="t-caption text-muted text-center">Paid through Google Play. Subscriptions renew until you cancel them in Google Play.</p>
      </div>
    </Sheet>
  );
}

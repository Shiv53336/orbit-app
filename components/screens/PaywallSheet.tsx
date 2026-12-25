"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { track } from "@/lib/analytics";
import { unlockTrip } from "@/lib/billing";
import { PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { isNative } from "@/lib/native";
import type { ProFeature } from "@/lib/paywall";
import { FREE_AI_IMPORTS_PER_TRIP, isProActive, type Entitlement } from "@/lib/plans";
import { buy, loadPrices, PurchaseCancelled, restorePurchases, type PlanPrices, type PurchaseKind } from "@/lib/purchases";
import type { AppUser } from "@/lib/types";
import { IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../ui/Sheet";
import { RollingNumber } from "../ui/SlidingTabs";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PassReceipt } from "./PassReceipt";
import { formatLike, readPrice, yearlySaving } from "./priceText";

/**
 * The paywall. Two reasons to open it:
 *   - "new-trip": the free first trip is used and there's no Trip Pass left
 *   - "unlock":   someone tapped a Pro feature in a free trip (tripId)
 * Prices come from Google Play in the person's own currency; until they arrive, or when a product
 * isn't on sale yet, no price is shown rather than one that might be wrong.
 * After a purchase the server counted, a ticket-style receipt shows; Done hands back (onDone).
 */

const PRO_FEATURES = ["Unlimited AI import of PDFs and screenshots", "AI help when you're running late", "Trip video in full HD, without the Orbit mark"];

const NO_PRICES: PlanPrices = { pass: null, monthly: null, yearly: null, yearlyTrial: false };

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
    <svg viewBox="0 0 200 200" aria-hidden className="pointer-events-none absolute -right-14 -top-10 w-[230px] pw-float">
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

/** Where a price goes: a soft block while Google Play answers, then words if it has none. */
function PriceGap({ waiting, wide = false }: { waiting: boolean; wide?: boolean }) {
  if (waiting) return <span role="status" aria-label="Loading the price" className={cn("inline-block rounded-lg bg-well animate-pulse align-middle", wide ? "w-28 h-9" : "w-14 h-6")} />;
  return <span className="t-label font-semibold text-muted tracking-normal">{isNative() ? "No price from Google Play yet" : "Price in Google Play"}</span>;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A full-screen dialog over the phone (the paywall and its receipt fill the screen, like a page).
 * Same behaviour as the kit's sheets: named, focus moves in to the heading, Tab stays inside,
 * the screen behind is inert, Escape / Android Back closes it, and focus goes back on close.
 */
function FullScreen({ label, onClose, className, children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  useEscape(true, onClose);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    // Everything behind: the app screen before the overlay root, and older overlays in it
    const made: Element[] = [];
    const mark = (n: Element) => {
      if (n === el || n.hasAttribute("inert")) return;
      n.setAttribute("inert", "");
      made.push(n);
    };
    const root = document.getElementById(OVERLAY_ROOT_ID);
    for (let n = root?.previousElementSibling; n; n = n.previousElementSibling) mark(n);
    if (root) for (const n of Array.from(root.children)) if (!n.contains(el)) mark(n);
    const h = el.querySelector<HTMLElement>("h2");
    (h ?? el).setAttribute("tabindex", "-1");
    (h ?? el).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.getClientRects().length > 0);
      // Moves focus itself: a sheet under this one (the new-trip form) also listens for Tab
      e.preventDefault();
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i < 0 || i === items.length - 1 ? 0 : i + 1;
      items[next].focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      for (const n of made) n.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if ((!now || now === document.body || !now.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <Overlay>
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} className={cn("absolute inset-0 z-[70] overflow-y-auto overscroll-contain no-scrollbar outline-none animate-sheet", className)}>
        {children}
      </div>
    </Overlay>
  );
}

const goldCta = "w-full min-h-14 rounded-2xl bg-gold-400 hover:bg-gold-500 text-ongold t-body font-extrabold press pw-gold-shadow flex items-center justify-center gap-2";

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
    void loadPrices()
      .catch(() => null)
      .then((p) => alive && setPrices(p ?? NO_PRICES));
    return () => {
      alive = false;
    };
  }, [reason]);

  useEffect(() => {
    if (!paid) return;
    const t = setTimeout(() => setShowReceipt(true), reducedMotion() ? 0 : 750);
    return () => clearTimeout(t);
  }, [paid]);

  const shown = prices ?? NO_PRICES;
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
      <FullScreen label="Payment successful" onClose={onDone} className="rcp-bg">
        <PassReceipt kind={paid.kind} prices={shown} tripName={tripName} reason={reason} at={paid.at} onDone={onDone} />
      </FullScreen>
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
          ? `Buy Trip Pass${shown.pass ? ` for ${shown.pass}` : ""}`
          : pick === "yearly"
            ? shown.yearlyTrial
              ? "Start 7-day free trial"
              : `Get Pro${shown.yearly ? ` for ${shown.yearly} a year` : ", billed yearly"}`
            : `Get Pro${shown.monthly ? ` for ${shown.monthly} a month` : ", billed monthly"}`;

  const working = busy === "buy" || busy === "use";
  const locked = !!busy || !!paid;
  const close = locked ? () => undefined : onClose;

  return (
    <FullScreen label={copy.title} onClose={close} className="bg-warmbg">
      <div className="min-h-full flex flex-col">
        <div className="pw-top relative overflow-hidden px-5 pt-[calc(var(--safe-t)+18px)] pb-[70px] text-white">
          <OrbitArt />
          <IconButton icon="x" label="Close" tone="onDark" onClick={close} disabled={locked} className="relative border border-white/20 backdrop-blur-md" />
          {/* Narrow enough to wrap before the globe instead of running under it */}
          <h2 className="relative mt-4 t-hero text-white max-w-[12ch] text-balance outline-none" style={{ fontSize: 30, lineHeight: 1.08, letterSpacing: "-0.03em" }}>
            {copy.title}
          </h2>
          <p className="relative mt-2 t-body pw-sub max-w-[32ch]" style={{ fontSize: 14, lineHeight: 1.5 }}>
            {copy.line}
          </p>
        </div>

        <div className="relative -mt-12 px-4 pb-[18px] flex flex-col gap-3">
          {!canUseExisting ? (
            <>
              <div
                role="group"
                aria-label="Orbit Pro"
                onClick={(e) => !(e.target as HTMLElement).closest("button") && setPassPicked(false)}
                className={cn("rounded-3xl bg-card p-4 shadow-deep outline-[2.5px] outline transition-[outline-color] duration-200", passPicked ? "outline-transparent" : "outline-orbit-700")}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="t-title text-ink" style={{ fontSize: 17, fontWeight: 800 }}>
                    Orbit Pro
                  </h3>
                  <span className="px-[9px] py-1 rounded-full bg-gold-50 text-gold-800 t-label font-extrabold" style={{ fontSize: 11, lineHeight: "14px" }}>
                    Unlimited trips
                  </span>
                </div>

                <div role="group" aria-label="Billing period" className="relative grid grid-cols-2 rounded-2xl bg-well p-1">
                  <span
                    aria-hidden
                    className="slide-pill absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl bg-card pw-knob"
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
                      className={cn("relative z-[1] min-h-11 flex items-center justify-center gap-1.5 t-body font-extrabold transition-colors duration-200", period === p ? "text-orbit-700" : "text-muted")}
                      style={{ fontSize: 14 }}
                    >
                      {p === "monthly" ? "Monthly" : "Yearly"}
                      {p === "yearly" && save !== null && (
                        <span key={period} className={cn("px-1.5 py-0.5 rounded-md bg-gold-400 text-ongold t-label font-extrabold", period === "yearly" && "animate-pop")} style={{ fontSize: 10, lineHeight: "12px" }}>
                          Save {save}%
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="flex items-baseline gap-1.5 min-w-0 text-ink" aria-live="polite" style={{ fontSize: 40, lineHeight: 1.2, fontWeight: 800, letterSpacing: "-0.03em" }}>
                    {current ? (
                      <RollingNumber value={current.value} format={(n) => (Math.abs(n - current.value) < 0.005 ? currentText : formatLike(current, n))} />
                    ) : currentText ? (
                      <span key={period} className="tabular-nums animate-fade-up">
                        {currentText}
                      </span>
                    ) : (
                      <PriceGap waiting={native && prices === null} wide />
                    )}
                    {currentText && <span className="t-label font-bold text-muted tracking-normal">{period === "yearly" ? "a year" : "a month"}</span>}
                  </p>
                  {twelve && (
                    <s className={cn("t-label text-muted tabular-nums", period !== "yearly" && "invisible")} aria-label={`${twelve} for 12 months`}>
                      {twelve}
                    </s>
                  )}
                </div>
                <p className="mt-0.5 t-label font-bold text-success min-h-5">
                  {period === "yearly" ? (shown.yearlyTrial ? "7 days free, then billed yearly" : "Billed yearly. Cancel any time in Google Play.") : "Cancel any time in Google Play."}
                </p>

                <ul className="mt-3.5 flex flex-col gap-[9px]">
                  {[...PRO_FEATURES, "Every new trip, for everyone in it"].map((f) => (
                    <li key={f} className="flex items-start gap-2.5 t-body font-semibold text-ink" style={{ fontSize: 14, lineHeight: "21px" }}>
                      <Tick className="mt-px" />
                      {f}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 t-label text-muted" style={{ fontSize: 12 }}>
                  Planning, invites, expenses, photos and the vault stay free on every trip.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPassPicked((v) => !v)}
                aria-pressed={passPicked}
                className={cn(
                  "w-full min-h-[76px] rounded-card bg-card px-4 py-3.5 flex items-center gap-3 text-left shadow-lift outline-[2.5px] outline transition-[outline-color] duration-200 press",
                  passPicked ? "outline-orbit-700" : "outline-transparent",
                )}
              >
                <span className="w-12 h-12 rounded-2xl bg-gold-50 text-gold-800 flex items-center justify-center shrink-0" aria-hidden>
                  <Icon name="ticket" className="w-[26px] h-[26px]" strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block t-body font-bold text-ink">Just this trip</b>
                  <span className="block t-label text-muted" style={{ fontSize: 12 }}>
                    Trip Pass: one trip, every feature, for the whole group. Yours to keep.
                  </span>
                </span>
                <span className="t-headline text-ink tabular-nums shrink-0">{shown.pass ?? <PriceGap waiting={native && prices === null} />}</span>
              </button>

              <p className="t-label font-semibold text-muted text-center" style={{ fontSize: 12 }}>
                {native ? "Google Play shows each country's own price." : "Purchases work in the Orbit app from Google Play."}
              </p>
            </>
          ) : (
            <div className="rounded-3xl bg-card p-4 shadow-deep space-y-3">
              <div className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-2xl bg-gold-50 text-gold-800 flex items-center justify-center shrink-0" aria-hidden>
                  <Icon name={pro ? "star" : "ticket"} className="w-6 h-6" strokeWidth={2} />
                </span>
                <span className="min-w-0">
                  <b className="block t-body font-bold text-ink">{pro ? "You have Orbit Pro" : `You have ${credits} Trip Pass${credits === 1 ? "" : "es"}`}</b>
                  <span className="block t-label text-muted">{pro ? "Unlock this trip with it, at no extra cost." : "Use one on this trip. It gets every feature, for everyone in it."}</span>
                </span>
              </div>
              <ul className="flex flex-col gap-[9px]">
                {PRO_FEATURES.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 t-body font-semibold text-ink" style={{ fontSize: 14, lineHeight: "21px" }}>
                    <Tick className="mt-px" />
                    {f}
                  </li>
                ))}
              </ul>
              <p className="t-label text-muted" style={{ fontSize: 12 }}>
                Planning, invites, expenses, photos and the vault stay free on every trip.
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="t-label font-semibold text-danger text-center">
              {error}
            </p>
          )}

          {native && !canUseExisting && (
            <button type="button" onClick={restore} disabled={locked} className="mx-auto min-h-11 px-4 t-label font-bold text-orbit-600 disabled:opacity-45">
              {busy === "restore" ? "Checking…" : "Restore purchases"}
            </button>
          )}
          <div className="text-center">
            <p className="t-label text-muted" style={{ fontSize: 11, lineHeight: "16px" }}>
              Paid through Google Play. Subscriptions renew until you cancel them in Google Play.
            </p>
            <p className="t-label text-muted" style={{ fontSize: 11 }}>
              <a href={TERMS_URL} target={native ? undefined : "_blank"} rel="noopener" className="min-h-11 px-2 inline-flex items-center underline underline-offset-2 hover:text-ink">
                Terms of use
              </a>
              <span aria-hidden>·</span>
              <a href={PRIVACY_URL} target={native ? undefined : "_blank"} rel="noopener" className="min-h-11 px-2 inline-flex items-center underline underline-offset-2 hover:text-ink">
                Privacy policy
              </a>
            </p>
          </div>
        </div>

        <div className="pw-cta-fade sticky bottom-0 mt-auto px-4 pt-3.5 pb-[max(1rem,var(--safe-b))]">
          <button
            type="button"
            onClick={canUseExisting ? useWhatIHave : purchase}
            disabled={locked || (!canUseExisting && !native)}
            aria-busy={working || undefined}
            className={cn(goldCta, !paid && "disabled:opacity-45")}
          >
            {working && <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden />}
            {paid && (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
                <path pathLength={1} d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.45s" }} />
              </svg>
            )}
            <span aria-live="polite">{ctaLabel}</span>
          </button>
        </div>
      </div>
    </FullScreen>
  );
}

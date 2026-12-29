"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { track } from "@/lib/analytics";
import { readEntitlement, unlockTrip, unlockWithPro } from "@/lib/billing";
import { useMyTrips } from "@/lib/hooks";
import { PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { isNative } from "@/lib/native";
import type { ProFeature } from "@/lib/paywall";
import { lockedOwnTrips, offerFor, type PaywallReason, type TicketKind } from "@/lib/paywallOffer";
import { FREE_AI_IMPORTS_PER_TRIP, PEOPLE_LIMIT, PHOTO_LIMIT, restoreResult, type Entitlement } from "@/lib/plans";
import { buy, loadPrices, PurchaseCancelled, restorePurchases, type PlanPrices, type PurchaseKind } from "@/lib/purchases";
import type { AppUser, Trip } from "@/lib/types";
import { paperBtn } from "../paper";
import { Icon } from "../ui/Icon";
import { RollingNumber } from "../ui/SlidingTabs";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";
import { PassReceipt } from "./PassReceipt";
import { FullScreen, Perks, radioKeys, TICKET_NAME, TicketBar } from "./paywall/parts";
import { formatLike, readPrice, yearlySaving } from "./priceText";

/**
 * The paywall: "Pick your ticket", as in the approved design. Three reasons to open it:
 *   - "new-trip": an agency's free client trip is used (`big`)
 *   - "unlock":   someone tapped a paid feature, or the trip is out of room for photos or people (tripId)
 *   - "profile":  from Profile, for no trip in particular
 * Which tickets are offered, and in which order, is decided in lib/paywallOffer.ts; `big`: only a Big Group Pass helps.
 * Prices come from Google Play in the person's own currency; until they arrive, or when a product
 * isn't on sale yet, no price is shown rather than one that might be wrong.
 * After a purchase the server counted, a ticket-style receipt shows; Done hands back (onDone).
 */

const NO_PRICES: PlanPrices = { pass: null, big: null, monthly: null, yearly: null, yearlyTrial: false };

type Period = "monthly" | "yearly";

/** Why the page opened, where that says more than "Pick your ticket" does */
function whyOpen(reason: PaywallReason, feature: ProFeature | undefined, only: TicketKind | null): { title: string; line?: string } {
  if (only === "big" && reason === "new-trip") return { title: "Your next client trip", line: "Your first client trip was free. Each new one needs a Big Group Pass." };
  if (only === "big") return { title: "A bigger group", line: `More than ${PEOPLE_LIMIT.normal} people can join and plan for free. To share more photos, the trip needs a Big Group Pass, for up to ${PEOPLE_LIMIT.big} people.` };
  if (reason === "new-trip") return { title: "Your free trip is used", line: "Every new trip after your first needs a Trip Pass or Orbit Pro. Trips you join stay free." };
  if (feature === "ai_import") return { title: "Your free imports are used", line: `Each free trip gets ${FREE_AI_IMPORTS_PER_TRIP} AI imports. A ticket gives everyone on the trip more.` };
  if (feature === "photos") return { title: "Room for more photos" };
  if (feature === "late_ai") return { title: "AI help when you're late" };
  if (feature === "video_hd") return { title: "Your trip video in full HD" };
  return { title: "Pick your ticket" };
}

/** Who pays and how often, for the ticket that is ticked */
function whoPays(kind: PurchaseKind): string {
  if (kind === "monthly" || kind === "yearly") return `You pay every ${kind === "yearly" ? "year" : "month"}, and everyone on the trips you make gets it.`;
  return "One person pays once, and everyone on the trip gets it.";
}

export function PaywallSheet({
  user,
  reason,
  tripId,
  trip,
  feature,
  big,
  entitlement,
  onClose,
  onDone,
}: {
  user: AppUser;
  reason: PaywallReason;
  tripId?: string;
  /** With "unlock": the trip, for its name and how many people are on it */
  trip?: Trip;
  /** Which Pro feature opened it (unlock), for the headline */
  feature?: ProFeature;
  /** Only a Big Group Pass helps: a client trip */
  big?: boolean;
  entitlement: Entitlement | null;
  onClose: () => void;
  /** After a purchase the server counted (and, for "unlock", the trip unlocked). `bought`: the pass and its price as Google Play showed it */
  onDone: (bought?: { kind: PurchaseKind; price: string | null }) => void;
}) {
  const [prices, setPrices] = useState<PlanPrices | null>(null);
  const [period, setPeriod] = useState<Period>("yearly");
  const { tickets, first } = useMemo(() => offerFor({ reason, feature, big, trip, entitlement }), [reason, feature, big, trip, entitlement]);
  const [picked, setPicked] = useState<TicketKind | null>(null);
  const ticket = tickets.find((t) => t.kind === picked) ?? tickets.find((t) => t.kind === first) ?? tickets[0];
  const on = ticket.kind;
  const pick: PurchaseKind = on === "pro" ? period : on;
  const [busy, setBusy] = useState<"buy" | "use" | "restore" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState<string | null>(null);
  const answer = useRef<HTMLDivElement>(null);
  // The answer sits under the tickets: it is brought up above the button that stays at the bottom
  useEffect(() => {
    const box = restored ? answer.current?.closest('[role="dialog"]') : null;
    if (!box || !answer.current) return;
    const under = answer.current.getBoundingClientRect().bottom - (box.querySelector(".tk-dock")?.getBoundingClientRect().top ?? innerHeight) + 12;
    if (under > 0) box.scrollBy({ top: under, behavior: reducedMotion() ? "auto" : "smooth" });
  }, [restored]);
  /** A purchase went through: the button ticks, then the receipt shows */
  const [paid, setPaid] = useState<{ kind: PurchaseKind; at: number; others: number } | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const native = isNative();
  const mine = useMyTrips(user.id);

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
  const waiting = native && prices === null;
  const monthlyP = readPrice(shown.monthly);
  const yearlyP = readPrice(shown.yearly);
  const save = yearlySaving(monthlyP, yearlyP);
  const twelve = monthlyP && save !== null ? formatLike(monthlyP, monthlyP.value * 12) : null;
  const priceOf = (k: TicketKind) => (k === "big" ? shown.big : k === "pass" ? shown.pass : period === "yearly" ? shown.yearly : shown.monthly);
  const price = priceOf(on);
  // Only used where a pass can go to a trip right away
  const use = ticket.have > 0 && reason === "unlock";

  /** Unlocks the trip the page was opened from */
  async function applyToTrip() {
    if (reason !== "unlock" || !tripId) return;
    await unlockTrip(tripId, on === "big");
    track("trip_unlocked", { via: on, feature: feature ?? "menu" });
  }

  async function purchase() {
    const kind = pick;
    setBusy("buy");
    setError(null);
    setRestored(null);
    try {
      await buy(kind, user.id);
    } catch (e) {
      if (!(e instanceof PurchaseCancelled)) setError((e as Error).message || "The purchase didn't go through");
      setBusy(null);
      return;
    }
    try {
      await applyToTrip();
      // Pro covers every trip this person makes, so the ones they made before are unlocked with it
      const others = on === "pro" ? await unlockWithPro(lockedOwnTrips(mine ?? [], user.id).flatMap((t) => (t.id === tripId ? [] : [t.id]))) : 0;
      setPaid({ kind, at: Date.now(), others });
    } catch (e) {
      setError(`You have your ${TICKET_NAME[on]}, but this trip couldn't be unlocked yet. Nothing more is charged: try again in a moment. (${(e as Error).message})`);
    } finally {
      setBusy(null);
    }
  }

  async function useWhatIHave() {
    setBusy("use");
    setError(null);
    try {
      await applyToTrip();
      toast("Unlocked for everyone on the trip");
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    setBusy("restore");
    setError(null);
    setRestored(null);
    try {
      const before = entitlement;
      await restorePurchases();
      // Google Play hands the purchases back one by one and the server checks each: a moment for that, then
      // what is on the account now is compared with what was there (lib/plans.ts restoreResult)
      await new Promise((r) => setTimeout(r, 2500));
      const after = await readEntitlement(user.id);
      setRestored(after ? restoreResult(before, after).text : "Couldn't check your purchases. Check your connection and try again.");
    } catch {
      setRestored("Couldn't reach Google Play. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  }

  const finish = () => onDone(paid ? { kind: paid.kind, price: paid.kind === "pass" ? shown.pass : paid.kind === "big" ? shown.big : null } : undefined);
  const receipt = !!paid && showReceipt;
  const why = whyOpen(reason, feature, tickets.length === 1 && on === "big" ? "big" : null);
  const locked = !!busy || !!paid;
  const close = receipt ? finish : locked ? () => undefined : onClose;

  const cta = busy === "use" ? "Unlocking…" : busy === "buy" ? "Waiting for Google Play…" : paid ? (on === "pro" ? "You're in" : "Pass ready") : use ? (on === "pro" ? "Unlock with Orbit Pro" : `Use a ${TICKET_NAME[on]}`) : on === "pro" ? (period === "yearly" && shown.yearlyTrial ? "Start 7-day free trial" : `Get Orbit Pro${price ? ` for ${price} a ${period === "yearly" ? "year" : "month"}` : ""}`) : `Get the ${TICKET_NAME[on]}${price ? ` for ${price}` : ""}`;
  const terms = use
    ? "You have already paid for it. Nothing is charged now."
    : !native
      ? "You can buy it in the Orbit app from Google Play."
      : on !== "pro"
        ? "Paid once through Google Play. It never renews."
        : period === "yearly" && shown.yearlyTrial
          ? `Free for 7 days, then ${shown.yearly ?? "billed"} a year through Google Play until you cancel there.`
          : `Paid through Google Play. It renews every ${period === "yearly" ? "year" : "month"} until you cancel there.`;

  return (
    <FullScreen label={receipt ? "Payment successful" : why.title} page={receipt ? "receipt" : "pick"} onClose={close} className={receipt ? "rcp-bg" : "tk-page"}>
      {receipt ? (
        <PassReceipt kind={paid.kind} prices={shown} tripName={trip?.name} reason={reason} others={paid.others} at={paid.at} onDone={finish} />
      ) : (
        <>
          <TicketBar onClose={close} disabled={locked} />
          <div className="tk-body">
            <h2 className="tk-h outline-none">{why.title}</h2>
            <p className="tk-lead" aria-live="polite">
              {why.line ? `${why.line} ` : ""}
              {!(why.line && tickets.length === 1) && whoPays(pick)}
            </p>
            <div role={tickets.length > 1 ? "radiogroup" : undefined} aria-label={tickets.length > 1 ? "Ticket" : undefined} onKeyDown={radioKeys}>
              {tickets.map((t) => {
                const sel = t.kind === on;
                const head = (
                  <>
                    {tickets.length > 1 && <span className="tk-dot" aria-hidden>{sel && <Icon name="check" strokeWidth={3.4} />}</span>}
                    <span className="tk-name">
                      <b>{TICKET_NAME[t.kind]}</b>
                      <small>{t.kind === "pro" ? "Every trip you make" : trip ? `Once, for ${trip.name}` : reason === "new-trip" ? "Once, for this trip" : "Once, for one trip"}</small>
                      {t.tooMany && <small className="tk-not">No photo sharing for {t.tooMany} people</small>}
                    </span>
                    <span className="tk-price">{t.have > 0 ? <span className="tk-have">{t.kind === "pro" ? "You have it" : `${t.have} left`}</span> : <Price text={priceOf(t.kind)} waiting={waiting} per={t.kind === "pro" ? period : undefined} />}</span>
                  </>
                );
                return (
                  <div key={t.kind} className={cn("tk", sel && "tk-on")}>
                    {tickets.length > 1 ? (
                      <button type="button" role="radio" aria-checked={sel} disabled={locked} onClick={() => setPicked(t.kind)} className="tk-head">
                        {head}
                      </button>
                    ) : (
                      <div className="tk-head">{head}</div>
                    )}
                    {sel && (
                      <div className="tk-in">
                        {t.tooMany && (
                          <p className="tk-warn">
                            {t.tooMany} people have joined this trip. This ticket shares photos between up to {PEOPLE_LIMIT.normal}, so only a Big Group Pass brings photo sharing back.
                          </p>
                        )}
                        {t.kind === "pro" && !t.have && (
                          <>
                            <div role="radiogroup" aria-label="How often you pay" className="tk-per" onKeyDown={radioKeys}>
                              {(["monthly", "yearly"] as const).map((p) => (
                                <button key={p} type="button" role="radio" aria-checked={period === p} disabled={locked} onClick={() => setPeriod(p)}>
                                  {p === "monthly" ? "Monthly" : "Yearly"}
                                  {p === "yearly" && save !== null && <span className="tk-save">Save {save}%</span>}
                                </button>
                              ))}
                            </div>
                            <p className="tk-when">
                              {period === "yearly" && twelve && (
                                <>
                                  12 months at the monthly price are {twelve}.{" "}
                                </>
                              )}
                              {period === "yearly" && shown.yearlyTrial ? "The first 7 days are free. " : ""}Cancel any time in Google Play.
                            </p>
                          </>
                        )}
                        <Perks kind={t.kind} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {on === "pro" && !ticket.have && !!lockedOwnTrips(mine ?? [], user.id).length && <p className="tk-free">The free trips you already made are unlocked with it too.</p>}
            <p className="tk-free">
              <b>Always free:</b> your plan, to-do, expenses, the Vault and {PHOTO_LIMIT.free} photos on each trip.
            </p>
            {native && !use && (
              <button type="button" onClick={() => void restore()} disabled={locked} className="tk-link">
                {busy === "restore" ? "Checking Google Play…" : "Restore purchases"}
              </button>
            )}
            <div role="status">
              {restored && (
                <div className="tk-say" ref={answer}>
                  {restored}
                  <button type="button" onClick={() => setRestored(null)}>
                    OK
                  </button>
                </div>
              )}
            </div>
            <div className="tk-foot">
              <a href={TERMS_URL} target={native ? undefined : "_blank"} rel="noopener">
                Terms of use
              </a>
              <a href={PRIVACY_URL} target={native ? undefined : "_blank"} rel="noopener">
                Privacy policy
              </a>
            </div>
          </div>

          <div className="tk-dock">
            {error && (
              <div role="alert" className="tk-say tk-bad mb-3">
                {error}
              </div>
            )}
            <button type="button" onClick={() => void (use ? useWhatIHave() : purchase())} disabled={locked || (!use && !native)} aria-busy={busy === "buy" || busy === "use" || undefined} className={paperBtn("gold", paid ? "!opacity-100" : undefined)}>
              {(busy === "buy" || busy === "use") && <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden />}
              {paid && (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
                  <path pathLength={1} d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.45s" }} />
                </svg>
              )}
              <span aria-live="polite">{cta}</span>
            </button>
            <p>{terms}</p>
          </div>
        </>
      )}
    </FullScreen>
  );
}

/** A price as Google Play wrote it, or why there is none yet. Between two prices in one style the figures roll. */
function Price({ text, waiting, per }: { text: string | null; waiting: boolean; per?: Period }): ReactNode {
  if (waiting) return <span role="status" aria-label="Loading the price" className="tk-wait animate-pulse" />;
  if (!text) return isNative() ? "No price from Google Play yet" : "Price in Google Play";
  const p = readPrice(text);
  return (
    <>
      <strong>{p ? <RollingNumber value={p.value} format={(n) => (Math.abs(n - p.value) < 0.005 ? text : formatLike(p, n))} /> : text}</strong>
      {per ? (per === "yearly" ? "a year" : "a month") : "once"}
    </>
  );
}

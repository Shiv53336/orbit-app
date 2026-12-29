"use client";

import { useState } from "react";
import { PLAY_SUBSCRIPTIONS_URL } from "@/lib/account";
import { unlockWithPro } from "@/lib/billing";
import { fmtDayYear, toISODate } from "@/lib/dates";
import { lockedOwnTrips, type TicketKind } from "@/lib/paywallOffer";
import { isProActive, type Entitlement } from "@/lib/plans";
import { namesOf } from "@/lib/profileStats";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { PaywallSheet } from "../PaywallSheet";
import { FullScreen, Perks, TICKET_NAME, TicketBar } from "./parts";

/** What this person has paid for: Orbit Pro with its date, passes not used yet, and where to change or cancel. */
export function PlanStatus({ user, entitlement, trips, onClose }: { user: AppUser; entitlement: Entitlement | null; trips: Trip[]; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [more, setMore] = useState(false);
  const pro = isProActive(entitlement);
  const passes = Math.max(0, entitlement?.passCredits ?? 0);
  const bigs = Math.max(0, entitlement?.bigCredits ?? 0);
  const have: { kind: TicketKind; line: string; tag: string }[] = [
    ...(pro ? [{ kind: "pro" as const, line: `Paid until ${fmtDayYear(toISODate(new Date(entitlement!.proUntil!)))}`, tag: entitlement?.proPlan === "yearly" ? "Yearly" : entitlement?.proPlan === "monthly" ? "Monthly" : "On" }] : []),
    ...(passes ? [{ kind: "pass" as const, line: "For any free trip", tag: `${passes} left` }] : []),
    ...(bigs ? [{ kind: "big" as const, line: "For a big group or a client trip", tag: `${bigs} left` }] : []),
  ];
  const locked = pro ? lockedOwnTrips(trips, user.id) : [];
  const title = pro ? "You have Orbit Pro" : passes + bigs === 1 ? "You have a pass to use" : "You have passes to use";

  async function unlockAll() {
    setBusy(true);
    const n = await unlockWithPro(locked.map((t) => t.id));
    setBusy(false);
    setSaid(n === locked.length ? (n === 1 ? "Your trip is unlocked." : `All ${n} trips are unlocked.`) : `${n} of ${locked.length} unlocked. Check your connection and try the rest again.`);
  }

  if (more) return <PaywallSheet user={user} reason="profile" entitlement={entitlement} onClose={() => setMore(false)} onDone={onClose} />;
  return (
    <FullScreen label={title} onClose={onClose} className="tk-page">
      <TicketBar onClose={onClose} />
      <div className="tk-body">
        <h2 className="tk-h outline-none">{title}</h2>
        <p className="tk-lead">{pro ? "Google Play renews it by itself until you cancel it there." : "To use one, open a free trip, then Trip info, and tap Unlock it for the whole group."}</p>
        {have.map((h) => (
          <section key={h.kind} aria-label={TICKET_NAME[h.kind]} className="tk tk-on">
            <div className="tk-head">
              <span className="tk-name">
                <b>{TICKET_NAME[h.kind]}</b>
                <small>{h.line}</small>
              </span>
              <span className="tk-have">{h.tag}</span>
            </div>
            <div className="tk-in">
              <Perks kind={h.kind} />
            </div>
          </section>
        ))}
        {(locked.length > 0 || said) && (
          <div className="tk-say mt-5" role="status">
            {locked.length > 0 ? `${namesOf(locked.map((t) => t.name))} ${locked.length === 1 ? "is" : "are"} still locked. You made ${locked.length === 1 ? "it" : "them"} before you had Orbit Pro, and unlocking costs nothing more.` : said}
            {locked.length > 0 && said && <span className="block mt-1.5">{said}</span>}
            {locked.length > 0 && (
              <button type="button" disabled={busy} onClick={() => void unlockAll()}>
                {busy ? "Unlocking…" : locked.length === 1 ? "Unlock it" : `Unlock all ${locked.length}`}
              </button>
            )}
          </div>
        )}
        {!pro && (
          <button type="button" className="tk-link" onClick={() => setMore(true)}>
            See the tickets
          </button>
        )}
      </div>
      <div className="tk-dock">
        <PaperButton tone="gold" onClick={onClose}>
          Done
        </PaperButton>
        {pro && (
          <a href={PLAY_SUBSCRIPTIONS_URL} target="_blank" rel="noreferrer" className="tk-link -mb-1">
            Manage or cancel in Google Play
          </a>
        )}
      </div>
    </FullScreen>
  );
}

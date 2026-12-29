"use client";

import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { openAgencySetup, setHomeMode, useAgencyState } from "@/lib/agency";
import { paidPlansEnabled, useEntitlement } from "@/lib/billing";
import { useClock24 } from "@/lib/clock";
import { fmtClock, sortTripsByPhase, tripPhase } from "@/lib/dates";
import { useMyTrips, useNow } from "@/lib/hooks";
import { CONTACT_EMAIL, PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { isNative } from "@/lib/native";
import { isProActive } from "@/lib/plans";
import { namesOf, profileStats } from "@/lib/profileStats";
import { getPrefs, setPrefs, subscribePrefs, type Prefs, type ThemeMode } from "@/lib/storage";
import type { AppUser, Trip } from "@/lib/types";
import { usesUpi } from "@/lib/upi";
import { Facts, Img, PaperPage, Ticket, useTripPicture } from "../paper";
import { InfoRow } from "../trip/info/rows";
import { Icon } from "../ui/Icon";
import { DeleteAccountSheet } from "./DeleteAccountSheet";
import { PhoneAlertsRow } from "./PhoneAlertsRow";
import { PaywallSheet } from "./PaywallSheet";
import { PlanStatus } from "./paywall/PlanStatus";
import { radioKeys } from "./paywall/parts";
import { NameSheet, UpiSheet } from "./profile/edit";
import { SignOut } from "./profile/SignOut";
import "./profile/profile.css";

const LOOKS: { key: ThemeMode; label: string }[] = [
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
  { key: "auto", label: "Auto" },
];

/** The clock, each choice as it looks */
const CLOCKS: { key: NonNullable<Prefs["clock"]> | "auto"; label: string; say: string }[] = [
  { key: "12", label: "4:30 PM", say: "12-hour clock, 4:30 PM" },
  { key: "24", label: "16:30", say: "24-hour clock, 16:30" },
  { key: "auto", label: "Auto", say: "Auto, like the phone" },
];

/** How each stamp lies: a little crooked, as if put on by hand */
const TILT = [-7, 4, -3];

function Stamp({ trip, tilt }: { trip: Trip; tilt: number }) {
  const pic = useTripPicture(trip);
  return (
    <span className="pf-stamp" style={{ "--r": `${tilt}deg` } as CSSProperties}>
      <i>
        <Img sources={pic.sources} />
      </i>
    </span>
  );
}

/**
 * Profile: the page about you, opened from the initial on Home. Your trips as stamps, what you have paid for, your
 * name and UPI ID, how Orbit looks and tells you things on this phone, help, and leaving.
 */
export function ProfileSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const now = useNow(60_000);
  const mine = useMyTrips(user.id);
  const trips = useMemo(() => sortTripsByPhase(mine ?? [], now), [mine, now]);
  const [edit, setEdit] = useState<"name" | "upi" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [plans, setPlans] = useState(false);
  const agencyState = useAgencyState(user.id);
  const theme = useSyncExternalStore(
    subscribePrefs,
    () => getPrefs().theme,
    () => "auto" as ThemeMode,
  );
  const clock = useSyncExternalStore(
    subscribePrefs,
    () => getPrefs().clock ?? "auto",
    () => "auto" as const,
  );
  useClock24();
  const entitlement = useEntitlement(user.id);
  const pro = isProActive(entitlement);
  const passes = Math.max(0, entitlement?.passCredits ?? 0);
  const bigs = Math.max(0, entitlement?.bigCredits ?? 0);
  // The place on the picture: where you are, else where you go next, else where you were last
  const picture = useTripPicture(trips[0] ?? { name: "", days: [] });
  const stats = profileStats(trips, now);
  // Trips you have been on or are on come first on the ticket, the newest at the front
  const shown = [...trips].sort((a, b) => Number(tripPhase(a, now).phase === "upcoming") - Number(tripPhase(b, now).phase === "upcoming"));
  const upi = usesUpi({ upiId: user.upiId, locale: typeof navigator === "undefined" ? undefined : navigator.language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const have = pro || passes + bigs > 0;
  const left = [passes ? `${passes} Trip ${passes === 1 ? "Pass" : "Passes"}` : "", bigs ? `${bigs} Big Group ${bigs === 1 ? "Pass" : "Passes"}` : ""].filter(Boolean).join(" and ");

  return (
    <>
      <PaperPage title={user.name} onClose={onClose} picture={picture} pill={pro ? "Orbit Pro" : "Your profile"} heading={user.name} sub={user.email ?? "Profile on this phone"} className="pf-page in-page">
        <Ticket label="Your trips" stub={trips.length ? <Facts items={[{ label: "Days away", value: stats.daysAway }, { label: "Places", value: stats.places }, { label: "Next up", value: stats.next }]} /> : undefined}>
          <div className="pf-top">
            <div>
              <h2 className="pp-tk-title !mt-0">{mine === null ? "Your trips" : trips.length ? `${trips.length} ${trips.length === 1 ? "trip" : "trips"}` : "No trips yet"}</h2>
              <p className="pp-note">{trips.length ? namesOf(shown.map((t) => t.name)) : mine === null ? "Looking for them" : "Each trip you go on leaves a stamp here."}</p>
            </div>
            {trips.length > 0 && (
              <div className="pf-stamps" aria-hidden>
                {shown.slice(0, 3).map((t, i) => (
                  <Stamp key={t.id} trip={t} tilt={TILT[i]} />
                ))}
              </div>
            )}
          </div>
        </Ticket>

        {(paidPlansEnabled() || have) && (
          <button type="button" onClick={() => setPlans(true)} className="pf-plan">
            <i aria-hidden>
              <Icon name="ticket" strokeWidth={1.9} />
            </i>
            <span>
              <b>{pro ? "You have Orbit Pro" : left ? `${left} to use` : "Get more from your trips"}</b>
              <small>{pro ? (left ? `Every trip you make has the extras. You also have ${left}.` : "Every trip you make has the extras") : left ? "Open a free trip, then Trip info, to unlock it" : "A pass for one trip, or Pro for all of them"}</small>
            </span>
            <Icon name="chevronRight" strokeWidth={1.9} />
          </button>
        )}

        <section aria-labelledby="pf-you">
          <h2 id="pf-you" className="in-head">
            Your details
          </h2>
          <div className="in-box pp-card">
            <InfoRow label="Name" title={user.name} onClick={() => setEdit("name")} />
            {upi && <InfoRow label="UPI ID" title={user.upiId || "Add it, so friends can pay you back"} onClick={() => setEdit("upi")} />}
          </div>
        </section>

        <section aria-labelledby="pf-phone">
          <h2 id="pf-phone" className="in-head">
            This phone
          </h2>
          <div className="in-box pp-card">
            <PhoneAlertsRow userId={user.id} />
            <div className="pf-look">
              <b id="pf-look">Look</b>
              <div className="pp-tabs" role="radiogroup" aria-labelledby="pf-look" onKeyDown={radioKeys}>
                {LOOKS.map((l) => (
                  <button key={l.key} type="button" role="radio" aria-checked={theme === l.key} aria-label={l.key === "auto" ? "Auto, like the phone" : l.label} onClick={() => setPrefs({ theme: l.key })}>
                    {l.label}
                  </button>
                ))}
              </div>
              {theme === "auto" && <p className="pp-note mt-2">Light or dark, as your phone is set.</p>}
            </div>
            <div className="pf-look">
              <b id="pf-clock">Times</b>
              <div className="pp-tabs" role="radiogroup" aria-labelledby="pf-clock" onKeyDown={radioKeys}>
                {CLOCKS.map((c) => (
                  <button key={c.key} type="button" role="radio" aria-checked={clock === c.key} tabIndex={clock === c.key ? 0 : -1} aria-label={c.say} onClick={() => setPrefs({ clock: c.key === "auto" ? undefined : c.key })}>
                    {c.label}
                  </button>
                ))}
              </div>
              {clock === "auto" && <p className="pp-note mt-2">As your phone is set: now {fmtClock(now)}.</p>}
            </div>
          </div>
        </section>

        <section aria-labelledby="pf-more">
          <h2 id="pf-more" className="in-head">
            More
          </h2>
          <div className="in-box pp-card">
            <InfoRow
              icon="agency"
              title={agencyState.agency ? agencyState.agency.name : "Are you a travel agency?"}
              sub={agencyState.agency ? "Open your agency's trips" : "Run your client trips on Orbit"}
              onClick={() => {
                onClose();
                if (agencyState.agency) setHomeMode(user.id, "agency");
                else openAgencySetup(user.id, true);
              }}
            />
            <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Orbit: help and feedback")}`} className="in-row no-underline">
              <Icon name="help" strokeWidth={1.9} />
              <span>
                <b>Help and feedback</b>
                <small>Write to {CONTACT_EMAIL.split("@")[0]}<wbr />@{CONTACT_EMAIL.split("@")[1]}</small>
              </span>
              <Icon name="chevronRight" strokeWidth={1.9} />
            </a>
          </div>
        </section>

        <SignOut user={user} />
        <div className="pf-foot">
          <a href={TERMS_URL} target={isNative() ? undefined : "_blank"} rel="noopener">
            Terms
          </a>
          <a href={PRIVACY_URL} target={isNative() ? undefined : "_blank"} rel="noopener">
            Privacy
          </a>
          <button type="button" onClick={() => setDeleting(true)}>
            Delete account
          </button>
        </div>
      </PaperPage>

      {edit === "name" && <NameSheet user={user} onClose={() => setEdit(null)} />}
      {edit === "upi" && <UpiSheet user={user} onClose={() => setEdit(null)} />}
      {deleting && <DeleteAccountSheet user={user} trips={mine} onClose={() => setDeleting(false)} />}
      {plans && (have ? <PlanStatus user={user} entitlement={entitlement} trips={mine ?? []} onClose={() => setPlans(false)} /> : <PaywallSheet user={user} reason="profile" entitlement={entitlement} onClose={() => setPlans(false)} onDone={() => setPlans(false)} />)}
    </>
  );
}

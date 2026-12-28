"use client";

import type { ReactNode } from "react";
import type { Agency } from "@/lib/agency";
import { fmtSpan, tripEndISO } from "@/lib/dates";
import { setOutcome } from "@/lib/onboarding";
import type { Trip } from "@/lib/types";
import { AgencyLogo } from "../../agency/AgencyLogo";
import { PaperButton, PaperHead, TripThumb } from "../../paper";
import { Icon } from "../../ui/Icon";

/** What some people have on Home besides their trips. Each is there only when it applies. */

export function AgencyCard({ agency, onOpen }: { agency: Agency; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="pp-card hm-note">
      <AgencyLogo name={agency.name} logo={agency.logo} className="w-[52px] h-[52px] rounded-2xl t-body" />
      <span className="flex-1">
        <b>{agency.name}</b>
        <small>Open your agency&apos;s trips</small>
      </span>
      <Icon name="chevronRight" className="w-5 h-5 text-control shrink-0" strokeWidth={1.9} />
    </button>
  );
}

/** Trips made on this phone before the account was in the cloud */
export function CloudCard({ count, progress, onMove }: { count: number; progress: string | null; onMove: () => void }) {
  const trips = `${count} trip${count === 1 ? "" : "s"}`;
  return (
    <section aria-label="Trips on this phone" className="pp-card p-4">
      <h2 className="pp-tk-title hm-first">Move my trips to the cloud</h2>
      <p className="pp-note">{trips} found on this phone. Upload them once so they sync across your devices.</p>
      <div className="pp-acts mt-3.5">
        <PaperButton tone="navy" disabled={!!progress} onClick={onMove}>
          {progress ?? `Move ${trips} to the cloud`}
        </PaperButton>
      </div>
    </section>
  );
}

/** Trips this person asked to join, until the organiser says yes */
export function Waiting({ trips }: { trips: Trip[] }) {
  if (!trips.length) return null;
  return (
    <section aria-labelledby="hm-waiting">
      <PaperHead id="hm-waiting" title="Waiting for approval" />
      <ul className="mt-3 space-y-3">
        {trips.map((t) => (
          <li key={t.id}>
            <button type="button" onClick={() => setOutcome({ kind: "requested", tripId: t.id })} className="pp-card hm-note">
              <TripThumb trip={t} />
              <span className="flex-1">
                <b>{t.name}</b>
                <small>
                  {fmtSpan(t.startDate, tripEndISO(t))}, run by {t.members.find((m) => m.role === "owner")?.name ?? "someone else"}
                </small>
              </span>
              <span className="hm-pending">
                <Icon name="lock" className="w-4 h-4 shrink-0" strokeWidth={2} />
                Pending
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Notices({ children }: { children: ReactNode }) {
  return <div className="hm-notices">{children}</div>;
}

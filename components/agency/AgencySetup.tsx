"use client";

import { useRef, useState, type FormEvent } from "react";
import { openAgencySetup, removeAgency, saveAgency, tripsToRefresh, type Agency } from "@/lib/agency";
import { useMyTrips } from "@/lib/hooks";
import { callableProblem } from "@/lib/phone";
import { squareCover } from "@/lib/image";
import { howSummary } from "@/lib/pay/lines";
import { repo } from "@/lib/repo";
import type { AppUser } from "@/lib/types";
import { Button } from "../ui/Button";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { TripCover } from "../ui/TripCover";
import { AgencyLogo } from "./AgencyLogo";
import { AgencyInput, LinkRow } from "./kit";
import { AgencyHowSheet } from "./pay/HowSheet";

/** A stand-in trip for the preview's cover strip */
const PREVIEW_TRIP = { name: "Kashi yatra", days: [], badge: undefined };

const LOGO_PX = 128;

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** First-time setup, and later edits: the name, logo and number travellers see on every trip the agency runs. */
export function AgencySetup({ user, agency }: { user: AppUser; agency: Agency | null }) {
  const [name, setName] = useState(agency?.name ?? "");
  const [city, setCity] = useState(agency?.city ?? "");
  const [phone, setPhone] = useState(agency?.phone ?? "");
  const [logo, setLogo] = useState<string | null>(agency?.logo ?? null);
  const [busy, setBusy] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const phoneProblem = callableProblem(phone);
  const valid = name.trim().length >= 2 && !phoneProblem;
  // The agency's client trips, so a change here reaches the ones still running (lib/agency.ts tripsToRefresh)
  const trips = useMyTrips(user.id);

  async function pickLogo(f: File | undefined) {
    if (!f) return;
    try {
      setLogo(await toDataUrl(await squareCover(f, LOGO_PX)));
    } catch {
      toastError("Couldn't read that image");
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      // What is set elsewhere (how travellers pay, the reminder wording) is kept
      const next = { ...agency, name: name.trim(), city: city.trim(), phone: phone.trim(), logo, createdAt: agency?.createdAt ?? Date.now() };
      await saveAgency(user.id, next, repo().kind === "firebase");
      // Trips that are coming up or under way show the new name, number and logo; finished ones keep theirs
      const stale = tripsToRefresh(trips ?? [], user.id, next, new Date());
      await Promise.all(stale.map((s) => repo().updateTrip(s.trip.id, { agency: s.agency }, s.trip).catch(() => undefined)));
      toast(agency ? (stale.length ? `Agency details saved, and updated on ${stale.length} trip${stale.length === 1 ? "" : "s"}` : "Agency details saved") : `${name.trim()} is set up`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-warmbg">
      <header className="px-4 pt-[max(1rem,calc(var(--safe-t)+0.5rem))] pb-1.5 flex items-center gap-2.5 shrink-0">
        <button type="button" onClick={() => openAgencySetup(user.id, false)} aria-label="Back" className="press w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0">
          <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
        </button>
        <h1 className="flex-1 min-w-0 t-title font-extrabold text-ink truncate">{agency ? "Agency details" : "Your agency"}</h1>
      </header>

      <form id="agency-form" onSubmit={submit} className="flex-1 overflow-y-auto no-scrollbar px-4 pt-2 pb-4 space-y-4">
        <h2 className="t-hero text-ink tracking-[-0.03em]">{agency ? "Your agency" : "Set up your agency"}</h2>
        <p className="t-body font-semibold text-muted -mt-3">Takes a minute. Your clients see this name and logo on every trip you run.</p>

        <div className="flex items-center gap-3.5 pt-1">
          <button type="button" onClick={() => file.current?.click()} aria-label={logo ? "Change your logo" : "Add your logo"} className="press relative shrink-0 rounded-card">
            <AgencyLogo name={name} logo={logo} className="w-[72px] h-[72px] rounded-card t-display font-extrabold" />
            <span aria-hidden className="absolute -right-1 -bottom-1 w-7 h-7 rounded-full bg-card border border-line text-orbit-700 flex items-center justify-center">
              <Icon name="camera" className="w-3.5 h-3.5" strokeWidth={2.2} />
            </span>
          </button>
          <div className="min-w-0">
            <p className="t-body font-bold text-ink">Your logo</p>
            <p className="t-label font-semibold text-muted">Optional. Your initials show until you add one.</p>
            <div className="flex gap-2 mt-1.5">
              <button type="button" onClick={() => file.current?.click()} className="press min-h-11 px-3 rounded-xl bg-orbit-50 text-orbit-600 dark:text-orbit-700 t-label font-extrabold">
                {logo ? "Change logo" : "Add your logo"}
              </button>
              {logo && (
                <button type="button" onClick={() => setLogo(null)} className="min-h-11 px-2 t-label font-semibold text-muted">
                  Remove
                </button>
              )}
            </div>
          </div>
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void pickLogo(e.target.files?.[0])} />
        </div>

        <AgencyInput id="ag-name" label="Agency name" required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Shree Yatra Travels" autoComplete="organization" />
        <AgencyInput id="ag-city" label="City" maxLength={40} value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g., Pune" autoComplete="address-level2" />
        <AgencyInput
          id="ag-phone"
          label="Contact number"
          type="tel"
          inputMode="tel"
          maxLength={20}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="With country code"
          autoComplete="tel"
          helper={phoneProblem ?? "Clients can call this number from their trip."}
        />

        {agency && (
          <div className="bg-card rounded-card border border-line shadow-xs overflow-hidden">
            <LinkRow icon="wallet" title="How travellers pay you" text={howSummary(agency.how, true)} onClick={() => setHowOpen(true)} />
          </div>
        )}

        <div className="space-y-2 pt-1">
          <p className="t-label font-medium text-muted mx-0.5">How clients will see it</p>
          <div className="bg-card rounded-card border border-line shadow-lift overflow-hidden">
            <TripCover trip={PREVIEW_TRIP} className="h-[86px]" />
            <div className="px-3.5 py-3 flex items-center gap-2.5">
              <AgencyLogo name={name} logo={logo} className="w-9 h-9 rounded-xl t-label" />
              <div className="min-w-0">
                <p className="t-label font-semibold text-muted">Trip by</p>
                <p className="t-body font-bold text-ink truncate">{name.trim() || "Your agency"}</p>
              </div>
            </div>
          </div>
        </div>
        {agency && (
          <button
            type="button"
            className="w-full min-h-11 t-label font-semibold text-danger"
            onClick={async () => {
              const go = await confirmAction({
                title: `Remove ${agency.name}?`,
                message: "You stop being an agency on Orbit: the agency home and these details go. Client trips you already made stay as they are, with the agency's name on them. You can set an agency up again later.",
                confirmLabel: "Remove agency",
                danger: true,
              });
              if (!go) return;
              await removeAgency(user.id, repo().kind === "firebase");
              toast("Agency removed");
            }}
          >
            Remove this agency
          </button>
        )}
      </form>

      {howOpen && agency && <AgencyHowSheet uid={user.id} agency={agency} onClose={() => setHowOpen(false)} />}

      <div className="shrink-0 px-4 pt-2 pb-[max(1.25rem,var(--safe-b))] bg-warmbg">
        <Button type="submit" form="agency-form" size="lg" full disabled={!valid} loading={busy} className="min-h-14 rounded-2xl font-extrabold shadow-lift">
          {agency ? "Save" : "Create agency"}
        </Button>
      </div>
    </section>
  );
}

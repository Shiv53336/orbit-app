"use client";

import { useRef, useState, type FormEvent } from "react";
import { openAgencySetup, saveAgency, type Agency } from "@/lib/agency";
import { squareCover } from "@/lib/image";
import { repo } from "@/lib/repo";
import type { AppUser } from "@/lib/types";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { AgencyLogo } from "./AgencyLogo";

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
  const file = useRef<HTMLInputElement>(null);
  const valid = name.trim().length >= 2;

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
      await saveAgency(user.id, { name: name.trim(), city: city.trim(), phone: phone.trim(), logo, createdAt: agency?.createdAt ?? Date.now() }, repo().kind === "firebase");
      toast(agency ? "Agency details saved" : `${name.trim()} is set up`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-warmbg">
      <header className="px-4 pt-2 pb-2 safe-top flex items-center gap-3 shrink-0">
        <button type="button" onClick={() => openAgencySetup(user.id, false)} aria-label="Back" className="w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0">
          <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
        </button>
        <h1 className="flex-1 min-w-0 t-headline text-ink truncate">{agency ? "Agency details" : "Set up your agency"}</h1>
      </header>

      <form id="agency-form" onSubmit={submit} className="flex-1 overflow-y-auto no-scrollbar px-4 pt-1 pb-4 space-y-4">
        <p className="t-body text-muted">Takes a minute. Your clients see this name and logo on every trip you run.</p>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => file.current?.click()}
            aria-label={logo ? "Change your logo" : "Add your logo"}
            className="w-[72px] h-[72px] rounded-2xl border-[1.5px] border-dashed border-orbit-400 bg-card text-orbit-600 flex items-center justify-center shrink-0 overflow-hidden"
          >
            {logo ? <AgencyLogo name={name} logo={logo} className="w-full h-full rounded-none" /> : <Icon name="camera" className="w-6 h-6" strokeWidth={1.9} />}
          </button>
          <div className="min-w-0">
            <p className="t-body font-semibold text-ink">{logo ? "Your logo" : "Add your logo"}</p>
            <p className="t-label text-muted">Optional. Your initials show until you add one.</p>
            {logo && (
              <button type="button" onClick={() => setLogo(null)} className="min-h-9 t-label font-semibold text-orbit-700">
                Remove
              </button>
            )}
          </div>
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void pickLogo(e.target.files?.[0])} />
        </div>

        <TextField id="ag-name" label="Agency name" required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Shree Yatra Travels" autoComplete="organization" />
        <TextField id="ag-city" label="City" maxLength={40} value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g., Pune" autoComplete="address-level2" />
        <TextField
          id="ag-phone"
          label="Contact number"
          type="tel"
          inputMode="tel"
          maxLength={20}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="With country code"
          autoComplete="tel"
          helper="Clients can call this number from their trip."
        />

        <div className="space-y-2">
          <p className="t-label font-semibold text-muted">How clients will see it</p>
          <div className="bg-card rounded-2xl border border-line p-3 flex items-center gap-3">
            <AgencyLogo name={name} logo={logo} />
            <div className="min-w-0">
              <p className="t-label text-muted">Trip by</p>
              <p className="t-body font-semibold text-ink truncate">{name.trim() || "Your agency"}</p>
            </div>
          </div>
        </div>
      </form>

      <div className="shrink-0 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-line bg-warmbg">
        <Button type="submit" form="agency-form" size="lg" full disabled={!valid} loading={busy}>
          {agency ? "Save" : "Create agency"}
        </Button>
      </div>
    </section>
  );
}

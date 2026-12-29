"use client";

import { useState, type FormEvent } from "react";
import { patchAgency, type Agency } from "@/lib/agency";
import { currencyForLocale } from "@/lib/money";
import { BANK_MAX, LINK_MAX, hasHow, tidyHow, tidyLink } from "@/lib/pay/remind";
import { repo } from "@/lib/repo";
import type { PayHow, UserId } from "@/lib/types";
import { isValidUpi } from "@/lib/upi";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { SwitchRow } from "../../ui/Toggle";
import { Area, Field, Foot, NeverHolds } from "./parts";
import { usePay } from "./usePay";

/**
 * The organiser's own ways to be paid, as they go under a reminder: a UPI ID (rupees), a web address of their
 * own pay page, and bank details in their own words. Nothing here is checked or handled by Orbit.
 */
function HowForm({ title, value, upi, extra, onSave, onClose }: { title: string; value: PayHow | null; /** Offer the UPI ID field */ upi: boolean; /** A switch under the fields; its state is passed to onSave */ extra?: { title: string; description: string; on: boolean }; onSave: (how: Required<PayHow>, extra: boolean) => void; onClose: () => void }) {
  const saved = tidyHow(value);
  const [vpa, setVpa] = useState(saved.upi);
  const [link, setLink] = useState(saved.link);
  const [bank, setBank] = useState(saved.bank);
  const [also, setAlso] = useState(extra?.on ?? false);
  const vpaError = vpa.trim() && !isValidUpi(vpa) ? "A UPI ID looks like yourname@bank" : null;
  const linkError = link.trim() && !tidyLink(link) ? "A web address looks like pay.yourbank.com/yourname" : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (vpaError || linkError) return;
    onSave(tidyHow({ upi: upi ? vpa : saved.upi, link, bank }), also);
    onClose();
  }

  return (
    <Sheet open onClose={onClose} guard title={title}>
      <form id="pay-how" onSubmit={submit} noValidate>
        <p className="py-hint py-hint-top">Each traveller sees this next to what they still owe, and it goes under your reminders. Fill in what you use.</p>
        {upi && <Field id="how-upi" label="UPI ID" value={vpa} onChange={(e) => setVpa(e.target.value)} placeholder="yourname@bank" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" maxLength={120} error={vpaError} helper="Each reminder gets a pay link and a code for the exact amount, straight to this ID." />}
        <Field id="how-link" label="Your pay page" value={link} onChange={(e) => setLink(e.target.value)} placeholder="pay.yourbank.com/yourname" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" maxLength={LINK_MAX} error={linkError} helper="A web page of your own, from your bank or card provider. Travellers pay you there." />
        <Area id="how-bank" label="Bank details, or anything else" rows={4} maxLength={BANK_MAX} value={bank} onChange={(e) => setBank(e.target.value)} placeholder={"Bank transfer to Your Agency Ltd\nAccount 0000 0000, sort code 00-00-00\nPut your name as the reference"} helper="Sent exactly as you write it." />
        {extra && (
          <div className="mt-4">
            <SwitchRow id="how-also" title={extra.title} description={extra.description} checked={also} onChange={setAlso} />
          </div>
        )}
        <NeverHolds>They pay you directly. Orbit never holds or checks the money.</NeverHolds>
        <Foot>
          <PaperButton type="submit" tone="navy" className="w-full" disabled={!!vpaError || !!linkError}>
            Save
          </PaperButton>
        </Foot>
      </form>
    </Sheet>
  );
}

/** How travellers pay on this trip. The agency itself can make it its usual way for other trips too. */
export function TripHowSheet({ onClose }: { onClose: () => void }) {
  const { pay, currency, how, usual, owner, savePay, saveUsualHow } = usePay();
  if (!pay) return null;
  return (
    <HowForm
      title="How travellers pay you"
      value={how}
      upi={currency === "INR" || !!tidyHow(how).upi}
      extra={owner ? { title: "Use this on my other trips too", description: "Trips that have no way to pay of their own will use it.", on: !hasHow(usual) } : undefined}
      onSave={(next, also) => {
        savePay((now) => ({ ...now, how: next }));
        if (also) saveUsualHow(next);
        toast("Saved. Your reminders now carry it.");
      }}
      onClose={onClose}
    />
  );
}

/** The agency's usual way to be paid, from agency settings: new trips start with it. */
export function AgencyHowSheet({ uid, agency, onClose }: { uid: UserId; agency: Agency; onClose: () => void }) {
  const rupees = currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language) === "INR";
  return (
    <HowForm
      title="How travellers pay you"
      value={agency.how ?? null}
      upi={rupees || !!tidyHow(agency.how).upi}
      onSave={(next) => {
        void patchAgency(uid, { how: next }, repo().kind === "firebase");
        toast("Saved. New trips will use it.");
      }}
      onClose={onClose}
    />
  );
}

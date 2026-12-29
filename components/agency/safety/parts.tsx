"use client";

import type { ReactNode } from "react";
import { DEFAULT_FORMAT } from "@/lib/safetyFile/file";
import { answerText } from "@/lib/safetyFile/form";
import type { SignedForm } from "@/lib/safetyFile/types";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { SignatureInk } from "./SignaturePad";
import "../people/people.css";
import "./safety.css";

/** The white card of the paper look: no outline, a soft shadow */
export const CARD = "pp-card";

/** One of the app's own small drawings, beside a heading or in an empty list */
export function Drawing({ name }: { name: "form" | "lead" | "sos" | "id" }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/art/m-${name}.jpg`} alt="" width={84} height={84} className="sf-pic" />;
}

/** A card that opens a screen or stands in for an empty list: a heading, a line of words, a drawing. */
export function DrawnCard({ title, text, pic, children }: { title: string; text: ReactNode; pic: "form" | "lead" | "sos" | "id"; children?: ReactNode }) {
  return (
    <div className={cn(CARD, "p-4 space-y-3.5")}>
      <div className="tv-side sf-side">
        <div>
          <h2 className="sf-h">{title}</h2>
          <p className="pp-note">{text}</p>
        </div>
        <Drawing name={pic} />
      </div>
      {children}
    </div>
  );
}

/** "2 Feb 2027, 7:42 PM", in the phone's own style: the same on screen and in the hand-over file */
export const fmtWhen = DEFAULT_FORMAT.when;

/** A small pale note with an icon: who can see this, what a record is */
export function Note({ icon = "info", tone = "navy", children }: { icon?: "info" | "lock" | "wifiOff" | "cloudCheck" | "alert"; tone?: "navy" | "gold" | "ok"; children: ReactNode }) {
  return (
    <p className={cn("rounded-2xl p-3.5 flex items-start gap-2.5 t-label font-semibold", tone === "gold" ? "bg-gold-50 border border-gold-200 text-gold-800" : tone === "ok" ? "bg-success-tint border border-success-line text-success" : "bg-orbit-50 text-orbit-700")}>
      <Icon name={icon} className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** A large tick row: the whole row is the target. */
export function BigTick({ checked, onChange, children, invalid, id }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode; invalid?: boolean; id?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-invalid={invalid || undefined}
      onClick={() => onChange(!checked)}
      className={cn("press w-full min-h-14 px-3.5 py-3 rounded-2xl border-[1.5px] flex items-start gap-3 text-left transition-colors duration-200 motion-reduce:transition-none", checked ? "bg-success-tint border-success-line" : invalid ? "bg-card border-danger" : "bg-card border-control")}
    >
      <span aria-hidden className={cn("w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-px transition-colors duration-200 motion-reduce:transition-none", checked ? "bg-success text-card" : "border-2 border-control bg-card")}>
        {checked && <Icon name="check" className="w-[18px] h-[18px]" strokeWidth={3.2} />}
      </span>
      <span className="flex-1 min-w-0 t-body font-semibold text-ink whitespace-pre-line [overflow-wrap:anywhere]">{children}</span>
    </button>
  );
}

/** Yes or no, as two large buttons. Neither is chosen to begin with: the traveller has to answer. */
export function YesNo({ value, onChange, label, invalid }: { value: boolean | undefined; onChange: (yes: boolean) => void; label: string; invalid?: boolean }) {
  const opt = (yes: boolean) => {
    const on = value === yes;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => onChange(yes)}
        className={cn(
          "press min-h-[52px] rounded-2xl border-[1.5px] t-body font-bold transition-colors duration-200 motion-reduce:transition-none",
          on ? (yes ? "bg-gold-50 border-gold-400 text-gold-800" : "bg-navy border-navy text-white dark:bg-orbit-600 dark:border-orbit-600") : invalid ? "bg-card border-danger text-ink" : "bg-card border-control text-ink",
        )}
      >
        {yes ? "Yes" : "No"}
      </button>
    );
  };
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={invalid || undefined} className="grid grid-cols-2 gap-2.5">
      {opt(false)}
      {opt(true)}
    </div>
  );
}

/** One signed version, laid out to read: the words, the answers, the signature, who and when. */
export function SignedPaper({ signed, filledBy, unsent }: { signed: SignedForm; filledBy: string | null; unsent: boolean }) {
  return (
    <div className="space-y-3">
      <div className={cn(CARD, "divide-y divide-line overflow-hidden")}>
        {signed.form.parts.map((p) =>
          p.kind === "text" ? (
            <div key={p.id} className="p-3.5">
              {p.title && <p className="t-label font-bold text-ink mb-1">{p.title}</p>}
              <p className="t-label text-muted whitespace-pre-line [overflow-wrap:anywhere]">{p.text}</p>
            </div>
          ) : (
            <div key={p.id} className="p-3.5">
              <p className="t-label font-semibold text-muted [overflow-wrap:anywhere]">{p.text}</p>
              <p className={cn("t-body font-semibold mt-0.5 whitespace-pre-line [overflow-wrap:anywhere]", p.kind === "yesno" && signed.answers[p.id]?.yes ? "text-gold-800" : "text-ink")}>{answerText(p, signed.answers[p.id])}</p>
            </div>
          ),
        )}
      </div>
      <div className={cn(CARD, "p-3.5 space-y-2")}>
        <SignatureInk signature={signed.signature} />
        <p className="t-body font-semibold text-ink [overflow-wrap:anywhere]">
          {signed.signerName}, <span className="tabular-nums">{fmtWhen(signed.signedAt)}</span>
        </p>
        {filledBy && <p className="t-label text-muted [overflow-wrap:anywhere]">Filled in on the phone of {filledBy}.</p>}
        <p className="t-label text-muted">
          {unsent ? "Saved on this phone. It sends when you have signal." : signed.receivedAt ? `Reached Orbit ${fmtWhen(signed.receivedAt)}.` : "Saved."} The time is from the phone&apos;s clock.
        </p>
      </div>
    </div>
  );
}

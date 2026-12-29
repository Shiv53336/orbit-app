"use client";

import { useState } from "react";
import { kindFile } from "@/lib/silhouette";
import { PaperButton } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import type { Source, Trouble } from "./model";
import { SourcePaper } from "./SourcePaper";

/** A navy row that leads on, in a white card. */
export function Way({ icon, title, sub, onClick }: { icon: IconName; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" className="im-row" onClick={onClick}>
      <Icon name={icon} strokeWidth={1.9} />
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <Icon name="chevronRight" strokeWidth={1.9} />
    </button>
  );
}

const PHOTO = "image/*";
const PDF = "application/pdf,.pdf,text/plain,.txt";
export type PickFiles = (accept: string, several?: boolean) => void;
export const pickPhotos = (pick: PickFiles) => pick(PHOTO, true);
export const pickPdf = (pick: PickFiles) => pick(PDF);

/** The start: bring a photo, a PDF or a message. */
export function PickStep({ online, ai, freeImports, error, onFiles, onPaste, onSample }: { online: boolean; ai: boolean; /** How many AI imports a free trip gets; null: no limit to speak of */ freeImports: number | null; error: string | null; onFiles: PickFiles; onPaste: () => void; onSample: () => void }) {
  const art = (["fort", "river", "lake"] as const).map(kindFile);
  return (
    <>
      <h2 id="im-title" data-page-head tabIndex={-1} className="im-h">
        Bring in a plan you already have
      </h2>
      <p className="im-sub">Orbit reads the days, times and places. You check it all before it goes in.</p>
      {!online ? (
        <p className="im-tell">
          <Icon name="wifiOff" className="w-[18px] h-[18px]" strokeWidth={1.9} />
          You&apos;re offline. A plan with days and times still works. Photos and scans need a connection.
        </p>
      ) : (
        !ai && (
          <p className="im-tell">
            <Icon name="info" className="w-[18px] h-[18px]" strokeWidth={1.9} />
            Orbit&apos;s AI isn&apos;t available right now. A plan with days and times still works.
          </p>
        )
      )}
      <div className="im-how" aria-hidden>
        <i className="pp-hand im-hand">
          Day 1<br />
          11 am old fort
          <br />
          boat, evening
          <br />
          Day 2<br />
          lake walk
        </i>
        <Icon name="chevronRight" strokeWidth={1.9} />
        <i>
          {art.map((a) => (
            <u key={a}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a} alt="" />
            </u>
          ))}
        </i>
      </div>
      {error && (
        <p className="nt-err mx-1 -mt-1.5 mb-3" role="alert">
          {error}
        </p>
      )}
      <div className="nt-box">
        <Way icon="camera" title="Photo or screenshot" sub="A page, a notice or a screen" onClick={() => pickPhotos(onFiles)} />
        <Way icon="file" title="PDF" sub="From an agent, hotel or friend" onClick={() => pickPdf(onFiles)} />
        <Way icon="pencil" title="Paste a message" sub="From WhatsApp, email or notes" onClick={onPaste} />
      </div>
      {freeImports !== null && <p className="nt-note text-center">A free trip gets {freeImports} AI imports. Pasted plans with days and times always work.</p>}
      <button type="button" className="nt-all" onClick={onSample}>
        Try it with a sample plan
      </button>
    </>
  );
}

/** Paste or type the plan. Its button is in the page's bar. */
export function PasteStep({ text, onText, error, onSample }: { text: string; onText: (t: string) => void; error: string | null; onSample: () => void }) {
  return (
    <>
      <h2 id="im-title" data-page-head tabIndex={-1} className="im-h">
        Paste your plan
      </h2>
      <p className="im-sub">Any order is fine. Put the day before its stops.</p>
      <textarea autoFocus className="im-text" value={text} onChange={(e) => onText(e.target.value)} aria-label="Your plan" aria-invalid={!!error} placeholder={"Tue 29 Dec\n9 am Old Fort\nMarket in the evening"} />
      {error && (
        <p className="nt-err mt-2 mx-1" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="nt-all" onClick={onSample}>
        Use a sample message
      </button>
    </>
  );
}

const STAGES = ["Opening it", "Finding days, times and places", "Putting the stops in order"];

/** While it is being read. A long plan takes a while, so it says what is going on and for how long. */
export function ReadingStep({ source, lines, stage, detail, elapsed, ai, onCancel }: { source: Source | null; lines: string[]; /** 0 to 3: how many of the three things are over */ stage: number; detail: string; elapsed: number; ai: boolean; onCancel: () => void }) {
  const clock = elapsed >= 5 ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}` : "";
  // It creeps on within a stage, so a long read does not look stuck, and never claims to be over
  const part = Math.min(0.97, (stage + (1 - Math.exp(-elapsed / 25)) * 0.9 + 0.12) / STAGES.length);
  return (
    <div className="im-reading im-mid">
      <h2 id="im-title" data-page-head tabIndex={-1} className="im-h">
        Reading your plan
      </h2>
      <p className="im-sub" role="status">
        {STAGES[Math.min(stage, STAGES.length - 1)]}
      </p>
      <div className="im-prog" aria-hidden>
        <i style={{ transform: `scaleX(${part.toFixed(3)})` }} />
      </div>
      <SourcePaper source={source} lines={lines} cut={lines.length > 12} />
      <p className="nt-note min-h-5">{[detail || (ai && elapsed >= 12 ? "Long plans can take up to 2 minutes" : ""), clock].filter(Boolean).join(", ")}</p>
      <button type="button" className="nt-all" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

/** It could not be read: why, and every other way on. */
export function FailStep({ trouble, locked, imports, onUnlock, onFiles, onPaste, onAgain, onAdd, onSave }: { trouble: Trouble; /** This free trip's AI imports are used up */ locked: boolean; imports: number; onUnlock: () => void; onFiles: PickFiles; onPaste: () => void; /** Reads the same thing once more */ onAgain?: () => void; onAdd?: () => void; onSave: (() => Promise<void>) | null }) {
  const [saving, setSaving] = useState(false);
  const photo = trouble.kind !== "pdf";
  // Another photo or a scan can only be read by the AI: no use while it can't be asked
  const ai = !trouble.wait;
  return (
    <>
      <div className="im-mid">
        {locked ? (
          <div className="im-lock" aria-hidden>
            <Icon name="lock" className="w-7 h-7" strokeWidth={1.9} />
          </div>
        ) : (
          <div className="im-blur" aria-hidden />
        )}
        <h2 id="im-title" data-page-head tabIndex={-1} className="im-h">
          {locked ? `You've used ${imports === 2 ? "both free" : "the free"} AI imports` : trouble.wait ? "Orbit can't read it right now" : "Orbit couldn't read this one"}
        </h2>
        <p className="im-sub" role="alert">
          {locked ? `Each trip gets ${imports} free. A Trip Pass or Orbit Pro removes the limit. A pasted plan with days and times still works.` : trouble.message}
        </p>
      </div>
      {locked && (
        <PaperButton tone="gold" className="w-full mt-4" onClick={onUnlock}>
          See Orbit Pro
        </PaperButton>
      )}
      <div className="nt-box mt-[22px]">
        {!locked && onAgain && <Way icon="rotate" title="Try again" sub={trouble.kind === "text" ? "With the same words" : photo ? "With the same photo" : "With the same file"} onClick={onAgain} />}
        {!locked && photo && ai && <Way icon="camera" title="Try another photo" sub="Hold it flat, in good light" onClick={() => pickPhotos(onFiles)} />}
        {!locked && !photo && <Way icon="file" title="Try another file" sub={ai ? "A PDF or a text file" : "A PDF with its words in it, not a scan"} onClick={() => pickPdf(onFiles)} />}
        <Way icon="pencil" title="Paste the words instead" sub={photo ? "Copy them from the message" : "Copy them from the file"} onClick={onPaste} />
        {!locked && !photo && ai && <Way icon="camera" title="Use a photo of it" sub="A screenshot of each page" onClick={() => pickPhotos(onFiles)} />}
        {onSave && (
          <Way
            icon="lock"
            title={saving ? "Saving" : "Keep the PDF in the Vault"}
            sub="Read it from there later"
            onClick={() => {
              if (saving) return;
              setSaving(true);
              void onSave().finally(() => setSaving(false));
            }}
          />
        )}
        {onAdd && <Way icon="plus" title="Add stops yourself" sub="Pick places from a list" onClick={onAdd} />}
      </div>
    </>
  );
}

"use client";

import { LIMITS, type DraftDay } from "@/lib/import/draft";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";

const rowsFor = (text: string, least = 2) => Math.min(8, Math.max(least, Math.ceil(text.length / 38)));

/** What the plan says of a day beside its stops: put right, or emptied to leave it out. Changes show at once behind it. */
export function DayFixSheet({ day: d, title, onChange, onDone, onClose }: { day: DraftDay; title: string; onChange: (patch: Partial<DraftDay>) => void; onDone: () => void; onClose: () => void }) {
  const notes = (d.notes ?? []).join("\n");
  return (
    <Sheet
      open
      onClose={onClose}
      title={<span className="t-headline">{title}</span>}
      footer={
        <PaperButton tone="navy" className="w-full" onClick={onDone}>
          Done
        </PaperButton>
      }
    >
      <label className="im-field">
        Night stay
        <input value={d.stay} maxLength={LIMITS.stay} placeholder="Hotel or town" onChange={(e) => onChange({ stay: e.target.value, stayEn: undefined })} />
      </label>
      <label className="im-field">
        About the stay
        <textarea value={d.stayNote ?? ""} rows={rowsFor(d.stayNote ?? "")} maxLength={LIMITS.stayNote} placeholder="Book ahead, parking" onChange={(e) => onChange({ stayNote: e.target.value || undefined })} />
      </label>
      <label className="im-field">
        Notes for the day, one to a line
        <textarea value={notes} rows={rowsFor(notes, 3)} placeholder="What everyone should know" onChange={(e) => onChange({ notes: e.target.value ? e.target.value.split("\n") : undefined })} />
      </label>
      <label className="im-field">
        If you leave late
        <textarea value={d.late ?? ""} rows={rowsFor(d.late ?? "")} maxLength={LIMITS.late} placeholder="What to skip, and by when to leave" onChange={(e) => onChange({ late: e.target.value || undefined })} />
      </label>
    </Sheet>
  );
}

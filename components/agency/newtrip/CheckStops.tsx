"use client";

import { useState } from "react";
import { fmtTime } from "@/lib/dates";
import { draftStats, LIMITS, MODE_META, TRANSPORT_MODES, type ImportDraft } from "@/lib/import/draft";
import { planDays, type ReadStop, type willSave } from "@/lib/clientTrip";
import { ReportSheet } from "../../safety/ReportSheet";
import { PaperButton } from "../../paper";
import { fieldCls } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { SwitchRow } from "../../ui/Toggle";
import { cn } from "../../ui/cn";

/** A stop from the itinerary while it is being checked */
export type CheckStop = ReadStop & { key: string; included: boolean; looking: boolean; /** Only this town was found: the pin stands on it */ town?: string };

function StopRow({ s, out, editing, onEdit, update }: { s: CheckStop; /** Ticked, and still not saved: why */ out: string; editing: boolean; onEdit: (on: boolean) => void; update: (p: Partial<CheckStop>) => void }) {
  const mode = MODE_META[s.mode];
  const small = out || [s.mode !== "stop" ? mode.label : "", s.note, s.coords ? "" : s.looking ? "Finding it on the map" : "No map pin yet"].filter(Boolean).join(", ");
  return (
    <li className="ah-stop">
      <div className="ah-stop-row">
        <button type="button" role="checkbox" aria-checked={s.included} onClick={() => update({ included: !s.included })} className="ah-stop-pick">
          <span className="ah-tick" aria-hidden>
            <Icon name="check" strokeWidth={3} />
          </span>
          <span>
            <b className={cn(!s.included && "line-through")}>
              {s.noTime ? "No time" : `${s.estimated ? "About " : ""}${fmtTime(s.time)}`}, {s.place || "no name"}
            </b>
            {small && <small>{small}</small>}
          </span>
        </button>
        <button type="button" onClick={() => onEdit(!editing)} aria-expanded={editing} aria-label={`Change ${s.place || "this stop"}`} className="w-11 h-11 shrink-0 grid place-items-center text-muted">
          <Icon name="pencil" className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
      </div>
      {editing && (
        <div className="ah-stop-edit">
          <div className="flex gap-2">
            <input type="time" value={s.noTime ? "" : s.time} aria-label={`Time for ${s.place}`} onChange={(e) => e.target.value && update({ time: e.target.value, estimated: false, noTime: undefined })} className={cn(fieldCls, "min-h-11 flex-1")} />
            <select value={s.mode} aria-label={`What kind of stop ${s.place} is`} onChange={(e) => update({ mode: e.target.value as CheckStop["mode"] })} className={cn(fieldCls, "min-h-11 flex-1 px-3")}>
              {TRANSPORT_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_META[m].label}
                </option>
              ))}
            </select>
          </div>
          <input value={s.place} maxLength={LIMITS.place} aria-label="Stop name" onChange={(e) => update({ place: e.target.value, placeEn: undefined, noteEn: undefined })} className={cn(fieldCls, "min-h-11")} />
          <input value={s.note} maxLength={LIMITS.note} placeholder="Add a note" aria-label={`Note for ${s.place}`} onChange={(e) => update({ note: e.target.value, noteEn: undefined })} className={cn(fieldCls, "min-h-11")} />
        </div>
      )}
    </li>
  );
}

/** Every stop that was read, by day: leave one out, or put its time, name or note right. */
export function CheckStops({ draft, stops, keep, byAi, keepPdf, onKeepPdf, update, onClose }: { draft: ImportDraft; stops: CheckStop[]; /** What will be saved of them (lib/clientTrip.ts willSave) */ keep: ReturnType<typeof willSave>; byAi: boolean; /** null: it did not come from a PDF */ keepPdf: boolean | null; onKeepPdf: (on: boolean) => void; update: (key: string, p: Partial<CheckStop>) => void; onClose: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const outOf = (s: CheckStop) => (keep.twice.has(s.key) ? "Written twice, so it is saved once" : keep.unnamed.has(s.key) ? "It has no name, so it is left out" : "");
  const [reporting, setReporting] = useState(false);
  const { targets } = planDays(draft);
  const stats = draftStats(draft);
  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title="Check the stops"
        snapPoints={["half", "full"]}
        initialSnap="full"
        footer={
          <PaperButton tone="navy" className="w-full" onClick={onClose}>
            {keep.saved === stops.length ? "All good" : `Use ${keep.saved} of ${stops.length} stops`}
          </PaperButton>
        }
      >
        <div className="space-y-4 pb-2">
          <p className="t-body text-muted -mt-1">
            Tap a stop to leave it out.
            {stats.estimated > 0 && ` ${stats.estimated} ${stats.estimated === 1 ? "time is" : "times are"} a guess.`}
            {stats.noTime > 0 && ` ${stats.noTime} ${stats.noTime === 1 ? "stop has" : "stops have"} no time.`}
            {!!draft.daysLeftOut && ` A trip can be up to ${LIMITS.days} days, so the last ${draft.daysLeftOut === 1 ? "day is" : `${draft.daysLeftOut} days are`} left out.`}
          </p>
          {draft.days.map((d, i) => {
            const list = stops.filter((s) => s.dayIdx === i);
            return (
              <section key={i} aria-label={`Day ${targets[i]}`}>
                <h3 className="t-title px-1 mb-1.5 [overflow-wrap:anywhere]">
                  Day {targets[i]}
                  {d.title && !/^day\s*\d+$/i.test(d.title.trim()) ? `, ${d.title}` : ""}
                </h3>
                {d.stay && <p className="t-label text-muted px-1 -mt-1 mb-1.5">Stay: {d.stay}</p>}
                {list.length > 0 && (
                  <ul className="ah-box">
                    {list.map((s) => (
                      <StopRow key={s.key} s={s} out={outOf(s)} editing={editing === s.key} onEdit={(on) => setEditing(on ? s.key : null)} update={(p) => update(s.key, p)} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          {keepPdf !== null && (
            <div className="ah-box p-4">
              <SwitchRow id="ah-keep" title="Keep the PDF in the trip's Vault" description="Everyone on the trip can open it" checked={keepPdf} onChange={onKeepPdf} />
            </div>
          )}
          {byAi && (
            <p className="t-label text-muted px-1">
              Orbit AI can get details wrong.{" "}
              <button type="button" onClick={() => setReporting(true)} className="relative font-semibold text-orbit-600 underline underline-offset-2 before:absolute before:-inset-3 before:content-['']">
                Report a problem
              </button>
            </p>
          )}
        </div>
      </Sheet>
      {reporting && (
        <ReportSheet
          target={{ kind: "ai-import", tripId: "", targetId: "", targetUserId: null, summary: `${draft.title || "New client trip"}: ${stats.days} days, ${stats.stops} stops${draft.language ? `, ${draft.language}` : ""}`, title: "Report a problem with this plan" }}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  );
}

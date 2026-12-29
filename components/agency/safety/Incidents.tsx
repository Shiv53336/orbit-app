"use client";

import { useState, type FormEvent } from "react";
import { travellers } from "@/lib/agency";
import { newId } from "@/lib/ids";
import { findsPerson } from "@/lib/names";
import { LONG_LIST } from "@/lib/people";
import { safetyStore } from "@/lib/safetyFile/cloud";
import { DONE_MAX, NOTE_MAX, OTHERS_MAX, PLACE_MAX, WHAT_MAX, incidentLog, involved, newIncident, newNote } from "@/lib/safetyFile/incidents";
import type { Incident, IncidentItem } from "@/lib/safetyFile/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { TextArea, TextField, fieldLabelCls } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { CHOICE } from "../kit";
import { SearchBox } from "../People";
import { SheetTitle, SoftButton } from "../people/parts";
import { CARD, DrawnCard, Note, fmtWhen } from "./parts";

/** "2027-02-06T14:05" for a date-and-time field, in the phone's own time */
function toField(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The incident log: every entry as it was written, newest first, each with its follow-up notes. */
export function IncidentList({ items, unsent }: { items: IncidentItem[]; unsent: string[] }) {
  const [noting, setNoting] = useState<Incident | null>(null);
  const log = incidentLog(items);
  if (!log.length) return <DrawnCard pic="sos" title="Nothing written down" text="If something happens on the trip, a slip, an illness, a lost bag, write it here while it is fresh." />;
  return (
    <>
      <ul className="space-y-2.5">
        {log.map(({ incident: i, notes }) => {
          const who = involved(i);
          return (
            <li key={i.id} className={cn(CARD, "p-4 space-y-2.5")}>
              <div>
                <h3 className="t-body font-bold text-ink [overflow-wrap:anywhere]">
                  <span className="tabular-nums">{fmtWhen(i.at)}</span>
                  {i.place ? ` · ${i.place}` : ""}
                </h3>
                {who && <p className="t-label font-semibold text-muted [overflow-wrap:anywhere]">Involved: {who}</p>}
              </div>
              <p className="t-body text-ink whitespace-pre-line [overflow-wrap:anywhere]">{i.what}</p>
              {i.done && (
                <div>
                  <p className="t-label font-bold text-muted">What was done</p>
                  <p className="t-body text-ink whitespace-pre-line [overflow-wrap:anywhere]">{i.done}</p>
                </div>
              )}
              <p className="t-caption font-medium text-muted [overflow-wrap:anywhere]">
                Written by {i.byName || "a tour leader"}, <span className="tabular-nums">{fmtWhen(i.savedAt)}</span>
                {unsent.includes(i.id) ? " · On this phone, sends when you have signal" : ""}
              </p>
              {notes.map((n) => (
                <div key={n.id} className="rounded-2xl bg-well p-3">
                  <p className="t-body text-ink whitespace-pre-line [overflow-wrap:anywhere]">{n.text}</p>
                  <p className="t-caption font-medium text-muted mt-1 [overflow-wrap:anywhere]">
                    Follow-up by {n.byName || "a tour leader"}, <span className="tabular-nums">{fmtWhen(n.savedAt)}</span>
                    {unsent.includes(n.id) ? " · On this phone, sends when you have signal" : ""}
                  </p>
                </div>
              ))}
              <SoftButton onClick={() => setNoting(i)} aria-label={`Add a follow-up note to the entry of ${fmtWhen(i.at)}`}>
                <Icon name="plus" className="w-4 h-4" strokeWidth={2.4} />
                Add a follow-up note
              </SoftButton>
            </li>
          );
        })}
      </ul>
      {noting && <NoteSheet incident={noting} onClose={() => setNoting(null)} />}
    </>
  );
}

/** Write down what happened. Saved once: after that it can only be added to. */
export function IncidentSheet({ onClose }: { onClose: () => void }) {
  const { trip, user } = useTripData();
  const [when, setWhen] = useState(() => toField(Date.now()));
  const [place, setPlace] = useState("");
  const [what, setWhat] = useState("");
  const [done, setDone] = useState("");
  const [people, setPeople] = useState<string[]>([]);
  const [others, setOthers] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const everyone = travellers(trip);
  const long = everyone.length > LONG_LIST;
  const picked = new Set(people);
  // Those chosen stay in view, first, whatever is typed
  const shown = long ? [...everyone.filter((m) => picked.has(m.id)), ...everyone.filter((m) => !picked.has(m.id) && query.trim() && findsPerson(query, m.name)).slice(0, LONG_LIST)] : everyone;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const at = new Date(when).getTime();
    const made = newIncident({ id: newId(), trip, by: user.id, at: Number.isFinite(at) ? at : NaN, place, what, people, others, done, now: Date.now() });
    if (!made.ok) {
      setWhy(made.why);
      return;
    }
    setBusy(true);
    try {
      await safetyStore().addIncident(trip.id, made.item);
      toast("Written in the incident log");
      onClose();
    } catch (err) {
      toastError((err as Error)?.message || "Couldn't save the entry");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>Write down an incident</SheetTitle>}
      guard
      snapPoints={["full"]}
      initialSnap="full"
      footer={
        <PaperButton tone="navy" className="w-full" type="submit" form="incident-form" loading={busy}>
          Save in the log
        </PaperButton>
      }
    >
      <form id="incident-form" onSubmit={(e) => void submit(e)} className="space-y-3.5">
        <Note icon="lock">Once saved, an entry can&apos;t be changed or removed, only added to with a follow-up note. Only your agency and this trip&apos;s tour leaders can read the log.</Note>
        <TextField label="When it happened" type="datetime-local" value={when} max={toField(Date.now() + 60_000)} onChange={(e) => setWhen(e.target.value)} required className="min-h-[52px]" />
        <TextField label="Where" value={place} onChange={(e) => setPlace(e.target.value)} maxLength={PLACE_MAX} placeholder="e.g., Second ladder, below the summit" helper="Type the place in your own words. Nothing is filled in for you." className="min-h-[52px]" />
        <TextArea label="What happened" rows={4} value={what} onChange={(e) => setWhat(e.target.value)} maxLength={WHAT_MAX} required error={why || undefined} placeholder="In your own words, in the order it happened" />
        <div>
          <p className={fieldLabelCls} id="inc-who">
            Who was involved
          </p>
          {long && <SearchBox value={query} onChange={setQuery} label={`Search ${everyone.length} people`} placeholder={`Search ${everyone.length} names`} className="mb-2" />}
          <div role="group" aria-labelledby="inc-who" className="flex flex-wrap gap-1.5">
            {shown.map((m) => (
              <button key={m.id} type="button" aria-pressed={picked.has(m.id)} onClick={() => setPeople((p) => (p.includes(m.id) ? p.filter((x) => x !== m.id) : [...p, m.id]))} className={cn(CHOICE(picked.has(m.id)), "min-h-12 max-w-full text-left")}>
                <span className="min-w-0 truncate">{m.name}</span>
              </button>
            ))}
          </div>
          {long && !query.trim() && people.length === 0 && <p className="t-label text-muted mt-1.5">Type a name to find someone.</p>}
        </div>
        <TextField label="Anyone else" value={others} onChange={(e) => setOthers(e.target.value)} maxLength={OTHERS_MAX} placeholder="e.g., The driver, a local guide" helper="People who are not on your list." className="min-h-[52px]" />
        <TextArea label="What was done" rows={3} value={done} onChange={(e) => setDone(e.target.value)} maxLength={DONE_MAX} placeholder="First aid given, who was called, where they were taken" />
      </form>
    </Sheet>
  );
}

function NoteSheet({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const made = newNote({ id: newId(), trip, by: user.id, incidentId: incident.id, text, now: Date.now() });
    if (!made.ok) {
      setWhy(made.why);
      return;
    }
    setBusy(true);
    try {
      await safetyStore().addIncident(trip.id, made.item);
      toast("Follow-up note added");
      onClose();
    } catch (err) {
      toastError((err as Error)?.message || "Couldn't save the note");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>Follow-up note</SheetTitle>}
      guard
      footer={
        <PaperButton tone="navy" className="w-full" type="submit" form="incident-note" loading={busy}>
          Add the note
        </PaperButton>
      }
    >
      <form id="incident-note" onSubmit={(e) => void submit(e)} className="space-y-3">
        <p className="t-label font-semibold text-muted [overflow-wrap:anywhere]">
          For the entry of <span className="tabular-nums">{fmtWhen(incident.at)}</span>
          {incident.place ? `, ${incident.place}` : ""}. The entry itself stays as it was written.
        </p>
        <TextArea label="What happened since" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={NOTE_MAX} autoFocus error={why || undefined} placeholder="e.g., Seen by a doctor at 6 pm. No fracture." />
      </form>
    </Sheet>
  );
}

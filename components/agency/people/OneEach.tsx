"use client";

/**
 * "One each": a file for each traveller, matched by the names in the files' own names (lib/groups/ticketFiles.ts).
 * Every match stands on this list to be checked, what is not certain is picked by hand, and nothing is saved or
 * shared before the button is pressed.
 */
import { useMemo, useState } from "react";
import { guests, travellers } from "@/lib/agency";
import { matchFiles } from "@/lib/groups/ticketFiles";
import { twinNotes } from "@/lib/groups/twins";
import { newId } from "@/lib/ids";
import { formatBytes } from "@/lib/money";
import { dayOfStop } from "@/lib/ops";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { TripDoc } from "@/lib/types";
import type { DocPreset } from "../../trip/DocSheet";
import { StopPickerField } from "../../trip/StopPicker";
import { useTripData } from "../../trip/TripContext";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { PersonPicker } from "../People";
import { Field, MenuLine, SheetTitle, many, nameLine } from "./parts";
import { tellAbout } from "./tickets";

/** The same limit as the Vault's own form (trip/DocSheet.tsx) */
const MAX_BYTES = 25 * 1024 * 1024;

interface Row {
  key: string;
  file: File;
  memberId: string | null;
  /** Left out by hand: not saved */
  out: boolean;
  maybe: string[];
}

export function OneEach({ files, about, onDone, onClose }: { files: File[]; about: DocPreset; onDone: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  const people = useMemo(() => travellers(trip), [trip]);
  const twins = useMemo(() => twinNotes(trip, people), [trip, people]);
  const tooBig = files.filter((f) => f.size > MAX_BYTES);
  const [rows, setRows] = useState<Row[]>(() => {
    const ok = files.filter((f) => f.size <= MAX_BYTES);
    const found = matchFiles(
      ok.map((f) => f.name),
      travellers(trip),
    );
    return ok.map((file, i) => ({ key: `${i}-${file.name}`, file, memberId: found[i].memberId, out: false, maybe: found[i].maybe }));
  });
  const [title, setTitle] = useState(about.title ?? "");
  const [stopId, setStopId] = useState(about.stopId ?? "");
  const [picking, setPicking] = useState<string | null>(null);
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState<{ at: number; of: number; later: boolean } | null>(null);

  const ready = rows.filter((r) => r.memberId && !r.out);
  const open = rows.filter((r) => !r.memberId && !r.out);
  /** How many the file names settled, before anyone was picked by hand */
  const [matched] = useState(ready.length);
  // The ones to look at first; after that in the order they were chosen
  const [order] = useState(() => [...rows].sort((a, b) => Number(!!a.memberId) - Number(!!b.memberId)).map((r) => r.key));
  const shown = order.flatMap((k) => rows.find((r) => r.key === k) ?? []);
  const has = new Map<string, number>();
  for (const r of ready) has.set(r.memberId!, (has.get(r.memberId!) ?? 0) + 1);
  const twice = [...has].filter(([, n]) => n > 1).map(([id]) => people.find((m) => m.id === id)?.name ?? "");
  const without = guests(trip).filter((m) => !has.has(m.id));
  const name = (id: string) => {
    const m = people.find((x) => x.id === id);
    return m ? [m.name, twins.get(id)].filter(Boolean).join(", ") : "";
  };
  const row = rows.find((r) => r.key === picking);
  const set = (key: string, patch: Partial<Row>) => {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setPicking(null);
  };

  /** Each file becomes its own document for its own traveller. Stops at the first that fails; the ones saved so far leave the list. */
  async function save(later: boolean) {
    if (!title.trim()) return setBad("Say what the tickets are for.");
    if (!ready.length || busy) return;
    const added: TripDoc[] = [];
    const done = new Set<string>();
    try {
      for (const [i, r] of ready.entries()) {
        setBusy({ at: i + 1, of: ready.length, later });
        const id = newId();
        const blobKey = `doc-${trip.id}-${id}-${Date.now().toString(36)}`;
        // Tickets keep their own bytes: a gate scanner needs the code sharp
        await repo().putBlob(blobKey, r.file, { private: later, ticket: !later });
        const doc: TripDoc = {
          id,
          tripId: trip.id,
          title: title.trim(),
          category: about.category ?? "Tickets & Darshan",
          stopId: stopId || null,
          day: stopId ? dayOfStop(trip, stopId) : null,
          code: "",
          details: "",
          file: { blobKey, name: r.file.name, mime: r.file.type || "application/octet-stream", bytes: r.file.size },
          visibility: later ? "private" : "shared",
          ...(about.bookingId ? { bookingId: about.bookingId } : {}),
          forMemberId: r.memberId,
          createdAt: Date.now() + i,
          createdBy: user.id,
        };
        await repo().add(trip.id, "docs", doc);
        added.push(doc);
        done.add(r.key);
      }
      toast(later ? `${many(added.length, "ticket")} saved. Only you can see them.` : `Sent to ${many(has.size, "traveller")}`);
      onDone();
    } catch (e) {
      toastError(`${added.length ? `Saved ${added.length} of ${ready.length}. The rest are still on this list. ` : ""}${(e as Error).message || "Couldn't save the tickets"}`);
      setRows((all) => all.filter((r) => !done.has(r.key)));
      setBusy(null);
    } finally {
      if (!later && added.length) tellAbout(trip, added);
    }
  }

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={<SheetTitle>Check the names</SheetTitle>}
        footer={
          <div className="space-y-2.5">
            {(open.length > 0 || busy) && (
              <p className="tv-sub text-center" role="status">
                {busy ? `Saving ${busy.at} of ${busy.of}…` : `${many(open.length, "file")} with nobody picked ${open.length === 1 ? "stays" : "stay"} here and ${open.length === 1 ? "is" : "are"} not sent.`}
              </p>
            )}
            <div className="pp-acts">
              <PaperButton tone="navy" icon="send" disabled={!ready.length || !!busy} loading={!!busy && !busy.later} onClick={() => void save(false)}>
                Send {ready.length || ""}
              </PaperButton>
              <PaperButton disabled={!ready.length || !!busy} loading={!!busy && busy.later} onClick={() => void save(true)}>
                Send later
              </PaperButton>
            </div>
          </div>
        }
      >
        <div className="space-y-3.5">
          <Field id="tx-title" label="What are they for?" maxLength={80} value={title} onChange={(e) => (setTitle(e.target.value), setBad(""))} placeholder="Train tickets" error={bad} />
          <div>
            <label htmlFor="tx-stop" className="tv-label">
              When
            </label>
            <StopPickerField id="tx-stop" value={stopId} onChange={setStopId} />
          </div>
        </div>
        <div>
          <p className="tv-label">Who gets which</p>
          <p className="tv-p" role="status">
            {matched ? `Orbit matched ${matched} of ${many(rows.length, "file")} by the name on the file.` : "No file name holds a traveller's whole name."} {open.length ? `Pick who the ${matched ? "other " : ""}${open.length === 1 ? "one is" : `${open.length} are`} for.` : "Look them all over before you send."}
          </p>
        </div>
        <div className="pp-card tv-in">
          {shown.map((r) => (
            <div key={r.key} className="tx-match">
              <span className="min-w-0">
                <span className="tv-sub">{formatBytes(r.file.size)}</span>
                <b className="tv-name">{r.file.name}</b>
              </span>
              <button type="button" onClick={() => setPicking(r.key)} disabled={!!busy} aria-label={`${r.file.name}: ${r.out ? "left out" : r.memberId ? name(r.memberId) : "nobody picked"}. Change`} className={cn("tx-whose", !r.memberId && !r.out && "tx-ask")}>
                <span className={cn(r.out && "text-muted")}>{r.out ? "Left out" : r.memberId ? name(r.memberId) : "Who is it?"}</span>
                <Icon name="chevronDown" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              </button>
            </div>
          ))}
        </div>
        {tooBig.length > 0 && <p className="tv-tint">{`${nameLine(tooBig.map((f) => f.name))} ${tooBig.length === 1 ? "is" : "are"} over 25 MB and cannot be added.`}</p>}
        {twice.length > 0 && <p className="tv-tint">{`${nameLine(twice)} ${twice.length === 1 ? "gets" : "get"} more than one file.`}</p>}
        {ready.length > 0 && without.length > 0 && <p className="tv-p">{`No file for ${without.length === 1 ? without[0].name : `${without.length} travellers: ${nameLine(without.map((m) => m.name), 6)}`}.`}</p>}
      </Sheet>
      {row && <WhoIsIt fileName={row.file.name} value={row.memberId ?? ""} maybe={row.maybe} onPick={(id) => set(row.key, { memberId: id, out: false })} onLeaveOut={() => set(row.key, { memberId: null, out: true })} onClose={() => setPicking(null)} />}
    </>
  );
}

/** One file: who is it for? The people whose name partly fits stand first. */
function WhoIsIt({ fileName, value, maybe, onPick, onLeaveOut, onClose }: { fileName: string; value: string; maybe: string[]; onPick: (id: string) => void; onLeaveOut: () => void; onClose: () => void }) {
  const { trip } = useTripData();
  const all = travellers(trip);
  const twins = twinNotes(trip, all);
  const people = [...maybe.flatMap((id) => all.find((m) => m.id === id) ?? []), ...all.filter((m) => !maybe.includes(m.id))];
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Who is it for?</SheetTitle>}>
      <p className="tv-p">{fileName}</p>
      <PersonPicker people={people} value={value} onChange={onPick} label="Traveller" phoneOf={(m) => recordOf(trip, m.id).phone} note={(m) => (twins.has(m.id) ? <span className="font-medium opacity-80">, {twins.get(m.id)}</span> : null)} />
      <div className="tv-menu">
        <MenuLine icon="x" onClick={onLeaveOut}>
          Leave this file out
        </MenuLine>
      </div>
    </Sheet>
  );
}

"use client";

/**
 * "One each": a file for each traveller, matched by the names in the files' own names (lib/groups/ticketFiles.ts).
 * A ticket sent to the wrong person shows a stranger's name and seat, so what is not certain stands first and is
 * picked by hand, every match stands on this list to be looked over, nothing is saved or shared before the button
 * is pressed, and Undo takes the tickets back out of the Vaults.
 */
import { useMemo, useRef, useState } from "react";
import { guests, travellers } from "@/lib/agency";
import { BOOKING_STATUSES, type BookingStatus, type Trip, type TripDoc } from "@/lib/types";
import { STATUS_LABEL, bookingStatus } from "@/lib/bookings";
import { matchFiles } from "@/lib/groups/ticketFiles";
import { twinNotes } from "@/lib/groups/twins";
import { newId } from "@/lib/ids";
import { dayOfStop, deleteDoc } from "@/lib/ops";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { DocPreset } from "../../trip/DocSheet";
import { StopPickerField } from "../../trip/StopPicker";
import { useTripData } from "../../trip/TripContext";
import { Choice } from "../../trip/todo/bits";
import { PaperButton } from "../../paper";
import { confirmAction } from "../../ui/Confirm";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { PersonPicker } from "../People";
import { Field, MenuLine, SheetTitle, SoftButton, many, nameLine } from "./parts";
import { bookWith, quietNote, readerWords, tellAbout, waitingBooking } from "./tickets";

/** The same limit as the Vault's own form (trip/DocSheet.tsx) */
const MAX_BYTES = 25 * 1024 * 1024;
/** Likely people offered under a file before the whole list */
const LIKELY = 3;

interface Row {
  key: string;
  file: File;
  memberId: string | null;
  /** Left out by hand: not saved */
  out: boolean;
  maybe: string[];
  /** Its name settled it, before anyone was picked by hand */
  sure: boolean;
}

/** Words that stand on the tickets of this trip and are nobody's name: its places, and what the booking is called */
const tripWords = (trip: Trip, about: DocPreset): string[] => [trip.name, about.title ?? "", ...(trip.destinations ?? []).map((d) => d.name), ...trip.days.flatMap((d) => d.stops.map((s) => s.place))];

export function OneEach({ files, about, onDone, onClose }: { files: File[]; about: DocPreset; onDone: () => void; onClose: () => void }) {
  const { trip, user, bookings } = useTripData();
  const people = useMemo(() => travellers(trip), [trip]);
  const twins = useMemo(() => twinNotes(trip, people), [trip, people]);
  const tooBig = files.filter((f) => f.size > MAX_BYTES);
  const [rows, setRows] = useState<Row[]>(() => {
    const ok = files.filter((f) => f.size <= MAX_BYTES);
    const found = matchFiles(
      ok.map((f) => f.name),
      travellers(trip),
      tripWords(trip, about),
    );
    return ok.map((file, i) => ({ key: `${i}-${file.name}`, file, memberId: found[i].memberId, out: false, maybe: found[i].maybe, sure: !!found[i].memberId }));
  });
  const [title, setTitle] = useState(about.title ?? "");
  const [stopId, setStopId] = useState(about.stopId ?? "");
  const [picking, setPicking] = useState<string | null>(null);
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState<{ at: number; of: number; later: boolean } | null>(null);
  /** Something was picked, left out or typed here: closing would lose it */
  const [touched, setTouched] = useState(false);
  /** Everything this list has sent so far, with what puts its booking back: Undo takes back all of it, also after a second try */
  const sent = useRef<{ docs: TripDoc[]; unbook: (() => Promise<void>)[] }>({ docs: [], unbook: [] });
  const [again, setAgain] = useState(false);
  // Adding tickets never decides by itself that the booking is done: the person says where it stands
  const booking = about.bookingId ? bookings.find((b) => b.id === about.bookingId) : undefined;
  const [mark, setMark] = useState<BookingStatus>(() => (booking && bookingStatus(booking) !== "open" ? bookingStatus(booking) : "booked"));

  const ready = rows.filter((r) => r.memberId && !r.out);
  const open = rows.filter((r) => !r.memberId && !r.out);
  const [total] = useState(rows.length);
  const [matched] = useState(() => rows.filter((r) => r.sure).length);
  const ask = rows.filter((r) => !r.sure);
  const sure = rows.filter((r) => r.sure);
  const has = new Map<string, number>();
  for (const r of ready) has.set(r.memberId!, (has.get(r.memberId!) ?? 0) + 1);
  const twice = [...has].filter(([, n]) => n > 1).map(([id]) => people.find((m) => m.id === id)?.name ?? "");
  const without = guests(trip).filter((m) => !has.has(m.id));
  const quiet = quietNote(
    ready.map((r) => ({ forMemberId: r.memberId })),
    trip,
  );
  const name = (id: string) => {
    const m = people.find((x) => x.id === id);
    return m ? [m.name, twins.get(id)].filter(Boolean).join(", ") : "";
  };
  const row = rows.find((r) => r.key === picking);
  const set = (key: string, patch: Partial<Row>) => {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setPicking(null);
    setTouched(true);
  };

  async function leave() {
    if (busy) return;
    if (touched && rows.length && !(await confirmAction({ title: "Leave this list?", message: "Nothing on it has been sent. The names you picked are not kept.", confirmLabel: "Leave", danger: true }))) return;
    onClose();
  }

  /** Each file becomes its own document for its own traveller. Stops at the first that fails; the ones saved so far leave the list. */
  async function save(later: boolean) {
    if (!ready.length || busy) return;
    if (!title.trim()) {
      setBad("Say what the tickets are for.");
      document.getElementById("tx-title")?.focus();
      return;
    }
    const added: TripDoc[] = [];
    const done = new Set<string>();
    let failed: Error | null = null;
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
    } catch (e) {
      failed = e as Error;
    }
    sent.current.docs.push(...added);
    if (added.length) {
      const forBooking = booking ?? waitingBooking(bookings, stopId, added[0].category);
      try {
        if (forBooking) sent.current.unbook.push(await bookWith(trip.id, forBooking, added[0].id, booking ? mark : null));
      } catch {
        // The tickets are in; only the booking could not be changed
        toastError("The tickets are saved, but the booking could not be updated. Change it in To-do.");
      }
      if (!later) tellAbout(trip, added);
    }
    const all = sent.current;
    const undo = {
      label: "Undo",
      run: () =>
        void (async () => {
          for (const d of all.docs.splice(0)) await deleteDoc(trip, d, []);
          for (const back of all.unbook.splice(0).reverse()) await back();
          toast(later ? "Tickets removed" : "Taken back. Nobody has them now.");
        })().catch((e: Error) => toastError(e.message || "Couldn't take them all back. Open the ticket to delete it.")),
    };
    if (failed) {
      toastError(`${added.length ? `Saved ${added.length} of ${ready.length}. The rest are still on this list. ` : ""}${failed.message || "Couldn't save the tickets"}`);
      setRows((all) => all.filter((r) => !done.has(r.key)));
      return setBusy(null);
    }
    const got = trip.members.filter((m) => has.has(m.id));
    toast(later ? `${many(added.length, "ticket")} saved. Only you can see ${added.length === 1 ? "it" : "them"}.` : `Sent to ${got.length === 1 ? got[0].name : readerWords(got, trip)}`, undo);
    // Files nobody was picked for stay, to be given to someone next
    if (!open.length) return onDone();
    setRows(open);
    setAgain(true);
    setTouched(false);
    setBusy(null);
  }

  return (
    <>
      <Sheet
        open
        onClose={() => void leave()}
        title={<SheetTitle>Check the names</SheetTitle>}
        footer={
          <div className="space-y-2.5">
            {(open.length > 0 || busy) && (
              <p className="tv-sub text-center" role="status">
                {busy ? `Saving ${busy.at} of ${busy.of}…` : `${many(open.length, "file")} ${open.length === 1 ? "has" : "have"} nobody yet and ${open.length === 1 ? "stays" : "stay"} here.`}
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
        <p className="tv-p" role="status">
          {again ? `${many(rows.length, "file")} left. Pick who ${rows.length === 1 ? "it is" : "they are"} for, or close this list.` : matched ? `Orbit matched ${matched} of ${many(total, "file")} by the name on the file. Look ${matched === 1 ? "it" : "them all"} over before you send.` : "Orbit was not sure about any of the files. Pick who each one is for."}
        </p>
        {ask.length > 0 && (
          <section aria-labelledby="tx-ask">
            <h3 className="tv-label" id="tx-ask">
              {open.length ? `Pick who, ${open.length}` : "You picked"}
            </h3>
            <div className="pp-card tv-in">
              {ask.map((r) => {
                const likely = r.maybe.slice(0, LIKELY);
                const pills = r.memberId && !likely.includes(r.memberId) ? [r.memberId, ...likely] : likely;
                return (
                  <div key={r.key} className="tx-who">
                    <b className="tv-name">{r.file.name}</b>
                    <div className="tv-pick" role="group" aria-label={`Who is ${r.file.name} for?`}>
                      {!r.out &&
                        pills.map((id) => (
                          <button key={id} type="button" aria-pressed={r.memberId === id} disabled={!!busy} onClick={() => set(r.key, { memberId: r.memberId === id ? null : id })}>
                            {name(id)}
                          </button>
                        ))}
                      <button type="button" className="tx-else" disabled={!!busy} onClick={() => setPicking(r.key)}>
                        {r.out ? "Left out. Change" : pills.length ? "Someone else" : "Choose who"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
        <div className="space-y-3.5">
          <Field id="tx-title" label="What are they for?" maxLength={80} value={title} onChange={(e) => (setTitle(e.target.value), setBad(""), setTouched(true))} placeholder="Train tickets" error={bad} />
          {booking && (
            <div>
              <p className="tv-label">Is “{booking.title}” fully booked now?</p>
              <Choice label="Where this booking stands" options={BOOKING_STATUSES.map((k) => ({ key: k, label: STATUS_LABEL[k] }))} value={mark} onChange={(k) => (setMark(k), setTouched(true))} />
              <p className="tv-sub mt-2 mx-1">Pick In progress if more tickets are still to come.</p>
            </div>
          )}
          <div>
            <label htmlFor="tx-stop" className="tv-label">
              When
            </label>
            <StopPickerField id="tx-stop" value={stopId} onChange={(id) => (setStopId(id), setTouched(true))} />
          </div>
        </div>
        {tooBig.length > 0 && <p className="tv-tint">{`${nameLine(tooBig.map((f) => f.name))} ${tooBig.length === 1 ? "is" : "are"} over 25 MB and cannot be added.`}</p>}
        {twice.length > 0 && <p className="tv-tint">{`${nameLine(twice)} ${twice.length === 1 ? "gets" : "get"} more than one file.`}</p>}
        {quiet && <p className="tv-tint">{quiet}</p>}
        {sure.length > 0 && (
          <section aria-labelledby="tx-sure">
            <h3 className="tv-label" id="tx-sure">
              Matched by name, {sure.length}
            </h3>
            <div className="pp-card tv-in">
              {sure.map((r) => (
                <div key={r.key} className="tv-row">
                  <span className="flex-1 min-w-0">
                    <b className="tx-to">{r.out ? "Left out" : r.memberId ? name(r.memberId) : "Nobody yet"}</b>
                    <span className="tv-sub">{r.file.name}</span>
                  </span>
                  <SoftButton onClick={() => setPicking(r.key)} disabled={!!busy} aria-label={`Change who ${r.file.name} is for, now ${r.out ? "left out" : r.memberId ? name(r.memberId) : "nobody"}`}>
                    Change
                  </SoftButton>
                </div>
              ))}
            </div>
          </section>
        )}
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

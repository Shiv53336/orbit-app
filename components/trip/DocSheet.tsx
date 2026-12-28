"use client";

import { notifyTrip } from "@/lib/push";
import { useEffect, useState, type FormEvent } from "react";
import { forgetBlobUrl } from "@/lib/hooks";
import { STATUS_LABEL, bookingStatus, statusPatch, ticketTitles } from "@/lib/bookings";
import { newId } from "@/lib/ids";
import { formatBytes } from "@/lib/money";
import { dayOfStop, deleteDoc } from "@/lib/ops";
import { seenBy, whoRuns } from "@/lib/papers";
import { mayDeleteDoc } from "@/lib/whose";
import { repo } from "@/lib/repo";
import { BOOKING_STATUSES, type BookingStatus, type DocFile, type DocVisibility, type TripDoc, type VaultCategory } from "@/lib/types";
import { paperBtn } from "../paper";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { VaultCategoryField } from "./CategoryPicker";
import { StopPickerField } from "./StopPicker";
import { Choice } from "./todo/bits";
import "./todo/todo.css";
import { useTripData } from "./TripContext";
import "./vault/vault.css";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

export interface DocPreset {
  title?: string;
  category?: VaultCategory;
  stopId?: string | null;
  /** Prep booking this doc is the ticket for */
  bookingId?: string;
  /** An agency ticket for one traveller: their member id, and their name for the sheet's heading */
  forMemberId?: string;
  forName?: string;
}

/** Where a new paper comes from. `take` opens the camera; the others can bring several files at once. */
const SOURCES: { icon: IconName; label: string; accept: string; take?: boolean }[] = [
  { icon: "camera", label: "Take a photo", accept: "image/*", take: true },
  { icon: "image", label: "Choose a photo or screenshot", accept: "image/*" },
  { icon: "file", label: "Choose a PDF", accept: "application/pdf" },
];

/** A file just picked, as a small picture of itself. */
function FileThumb({ file, mime }: { file?: File; mime: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <span className="vt-im" aria-hidden>
      <Icon name={mime.startsWith("image/") ? "image" : "file"} className="w-6 h-6" strokeWidth={1.8} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" />}
    </span>
  );
}

export function DocSheet({ doc, preset, onClose, onSaved }: { doc: TripDoc | null; preset?: DocPreset; onClose: () => void; onSaved?: (doc: TripDoc) => void }) {
  const { trip, user, bookings } = useTripData();
  const [title, setTitle] = useState(doc?.title ?? preset?.title ?? "");
  const [category, setCategory] = useState<VaultCategory>(doc?.category ?? preset?.category ?? "Tickets & Darshan");
  const [code, setCode] = useState(doc?.code ?? "");
  const [stopId, setStopId] = useState(doc?.stopId ?? preset?.stopId ?? "");
  const [visibility, setVisibility] = useState<DocVisibility>(doc?.visibility ?? (preset?.category === "Personal IDs" ? "private" : "shared"));
  const [details, setDetails] = useState(doc?.details ?? "");
  // A new document can take several files at once (four train tickets): each becomes its own Vault document
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const newFile = newFiles[0] ?? null;
  const [dropFile, setDropFile] = useState(false);
  // A new paper starts with where it comes from; "Type it in" (or a file) moves on to the details
  const [typing, setTyping] = useState(false);
  const picking = !doc && !typing && !newFiles.length;
  const [busy, setBusy] = useState(false);
  const currentFile = dropFile ? null : doc?.file ?? null;
  // Attaching a ticket never decides by itself that the booking is done: the person says where it stands
  const forBooking = preset?.bookingId ? bookings.find((b) => b.id === preset.bookingId) : undefined;
  const [mark, setMark] = useState<BookingStatus>(() => (forBooking && bookingStatus(forBooking) !== "open" ? bookingStatus(forBooking) : "booked"));
  const mine = !doc || doc.createdBy === user.id;
  // Deleting a shared document is for the person who added it and whoever runs the trip (lib/whose.ts)
  const mayDelete = !!doc && (doc.visibility === "private" || mayDeleteDoc(trip, user.id, doc));

  async function discardBlob(f: DocFile | null | undefined) {
    if (!f) return;
    await repo().deleteBlob(f.blobKey);
    forgetBlobUrl(f.blobKey);
  }

  function pickCategory(c: VaultCategory) {
    setCategory(c);
    // Only its owner can take a document private: for anyone else that would remove it from the group
    if (c === "Personal IDs" && visibility !== "private" && mine) {
      setVisibility("private");
      toast("Set to Only you, as it is an ID");
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const base = {
        category,
        // Kept as it was typed: a reference like "aB3-xK9" is not the same booking in capitals
        code: code.trim(),
        stopId: stopId || null,
        day: stopId ? dayOfStop(trip, stopId) : doc?.stopId ? null : doc?.day ?? null,
        details: details.trim(),
        visibility,
      };
      async function upload(id: string, f: File): Promise<DocFile> {
        const blobKey = `doc-${trip.id}-${id}-${Date.now().toString(36)}`;
        // Tickets keep their original bytes: gate scanners need the QR sharp.
        await repo().putBlob(blobKey, f, { private: visibility === "private", ticket: !!(doc?.forMemberId ?? preset?.forMemberId) });
        return { blobKey, name: f.name, mime: f.type || "application/octet-stream", bytes: f.size };
      }
      let saved: TripDoc;
      let count = 1;
      if (doc) {
        let file: DocFile | null = currentFile;
        if (dropFile || newFile) await discardBlob(doc.file);
        if (newFile) file = await upload(doc.id, newFile);
        const data = { ...base, title: title.trim(), file };
        await repo().update(trip.id, "docs", doc.id, data);
        saved = { ...doc, ...data };
      } else {
        // One Vault document per file, so each ticket opens on its own and more can be added later
        count = Math.max(1, newFiles.length);
        const titles = ticketTitles(title, count);
        const added: TripDoc[] = [];
        for (let i = 0; i < count; i++) {
          const id = newId();
          const file = newFiles[i] ? await upload(id, newFiles[i]) : null;
          const one: TripDoc = { ...base, title: titles[i], file, ...(preset?.bookingId ? { bookingId: preset.bookingId } : {}), ...(preset?.forMemberId ? { forMemberId: preset.forMemberId } : {}), id, tripId: trip.id, createdAt: Date.now() + i, createdBy: user.id };
          await repo().add(trip.id, "docs", one);
          added.push(one);
        }
        saved = added[0];
        if (visibility !== "private") notifyTrip(trip.id, "doc", { id: saved.id, count });
      }
      const id = saved.id;
      if (preset?.bookingId) await repo().update(trip.id, "bookings", preset.bookingId, { ...(forBooking?.docId ? {} : { docId: id }), ...statusPatch(mark) });
      else if (!doc && stopId) {
        // A doc for a stop that has a booking still waiting for its ticket is linked to it. Its status stays as the person left it.
        const open = bookings.find((b) => b.stopId === stopId && !b.docId && b.category === category);
        if (open) await repo().update(trip.id, "bookings", open.id, { docId: id });
      }
      toast(doc ? "Paper saved" : count > 1 ? `${count} papers saved in the Vault` : `${saved.title} saved in the Vault`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toastError(`Couldn't save: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!doc || !mayDelete) return;
    const undo = await deleteDoc(trip, doc, bookings);
    toast(`Removed “${doc.title}”`, { label: "Undo", run: () => void undo() });
    onClose();
  }

  // What is shown as attached: files just picked, or the one already saved on this document
  const shown: { name: string; bytes: number; mime: string; fresh: boolean; at: number }[] = newFiles.length
    ? newFiles.map((f, at) => ({ name: f.name, bytes: f.size, mime: f.type || "application/octet-stream", fresh: true, at }))
    : currentFile
      ? [{ name: currentFile.name, bytes: currentFile.bytes, mime: currentFile.mime, fresh: false, at: 0 }]
      : [];

  function pickFiles(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    const ok = picked.filter((f) => f.size <= MAX_FILE_BYTES);
    if (ok.length < picked.length) toast(picked.length === 1 ? `That file is ${formatBytes(picked[0].size)}. Keep each file under 25 MB` : `${picked.length - ok.length} of those files are over 25 MB and were left out`);
    if (!ok.length) return;
    // An existing document holds one file; a new one can take several
    setNewFiles((cur) => (doc ? [ok[0]] : [...cur, ...ok].slice(0, 10)));
    setDropFile(false);
    if (!title.trim()) setTitle(ok[0].name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " "));
  }

  // An agency's ticket for one traveller: that traveller and the agency see it, or for now the agency alone
  const who = preset?.forName ?? trip.members.find((m) => m.id === doc?.forMemberId)?.name;
  const source = (x: (typeof SOURCES)[number]) => (
    <label key={x.label} className="td-o">
      <input
        type="file"
        accept={x.accept}
        capture={x.take ? "environment" : undefined}
        multiple={!doc && !x.take}
        className="sr-only"
        onChange={(e) => {
          pickFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <Icon name={x.icon} className="w-5 h-5 text-orbit-600" strokeWidth={1.9} />
      <span>{x.label}</span>
      <Icon name="chevronRight" className="w-5 h-5 text-muted" strokeWidth={1.9} />
    </label>
  );

  if (picking)
    return (
      <Sheet open onClose={onClose} title={who ? `Tickets for ${who}` : preset?.bookingId && preset.title ? `Ticket for ${preset.title}` : "Add to the Vault"}>
        <div>
          {SOURCES.map(source)}
          <button type="button" onClick={() => setTyping(true)} className="td-o">
            <Icon name="pencil" className="w-5 h-5 text-orbit-600" strokeWidth={1.9} />
            <span>Type in the number</span>
            <Icon name="chevronRight" className="w-5 h-5 text-muted" strokeWidth={1.9} />
          </button>
        </div>
        <p className="td-hint">{who ? `Only ${seenBy(trip, "they")} see these in the app.` : "Opens with no signal. Each file can be up to 25 MB, and you can choose several at once."}</p>
      </Sheet>
    );

  return (
    <Sheet
      open
      guard
      onClose={onClose}
      title={doc ? "Edit this paper" : who ? `Tickets for ${who}` : "Check the details"}
      footer={
        <button type="submit" form="doc-form" disabled={busy || !title.trim()} aria-busy={busy || undefined} className={paperBtn("navy", "w-full")}>
          {busy ? "Saving" : doc ? "Save" : "Put in the Vault"}
        </button>
      }
    >
      <form id="doc-form" onSubmit={save} className="space-y-3">
        {shown.length > 0 && (
          <div className="vt-files">
            {shown.map((f) => (
              <div key={`${f.name}-${f.at}`} className="vt-file">
                <FileThumb file={f.fresh ? newFiles[f.at] : undefined} mime={f.mime} />
                <span>
                  <b>{f.name}</b>
                  <small>{formatBytes(f.bytes)}</small>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (f.fresh) {
                      // The last one taken off a new paper: stay on its details, where another can be added
                      setTyping(true);
                      setNewFiles((cur) => cur.filter((_, i) => i !== f.at));
                    } else setDropFile(true);
                  }}
                  aria-label={`Remove ${f.name}`}
                >
                  <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
                </button>
              </div>
            ))}
            {newFiles.length > 1 && (
              <p className="td-hint">
                Each file is its own paper, named “{title.trim() || "…"} 1/{newFiles.length}” and so on.
              </p>
            )}
          </div>
        )}
        {(shown.length === 0 || (!doc && newFiles.length < 10)) && (
          <label className="td-o">
            <input
              type="file"
              accept="application/pdf,image/*"
              multiple={!doc}
              className="sr-only"
              onChange={(e) => {
                pickFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <Icon name="plus" className="w-5 h-5 text-orbit-600" strokeWidth={1.9} />
            <span>{shown.length ? "Add another file" : "Add a photo or PDF"}</span>
          </label>
        )}

        {forBooking && (
          <div>
            <p className="td-lab">Is “{forBooking.title}” fully booked now?</p>
            <Choice label="Where this booking stands" options={BOOKING_STATUSES.map((k) => ({ key: k, label: STATUS_LABEL[k] }))} value={mark} onChange={setMark} />
            <p className="td-hint mt-2">Pick In progress if more tickets are still to come.</p>
          </div>
        )}

        <div>
          <label className="td-lab" htmlFor="doc-title">
            Name
          </label>
          <input id="doc-title" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Train home" className="td-wf" />
        </div>
        <div>
          <label className="td-lab" htmlFor="doc-ref">
            Booking number or PNR
          </label>
          <input id="doc-ref" maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="8412 556 203" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="td-wf" />
        </div>
        <div>
          <label className="td-lab" htmlFor="doc-stop">
            For which stop
          </label>
          <div className="td-pick">
            <StopPickerField id="doc-stop" value={stopId} onChange={setStopId} title="Which stop is it for?" />
          </div>
        </div>
        <div>
          <label className="td-lab" htmlFor="doc-cat">
            Kind of paper
          </label>
          <div className="td-pick">
            <VaultCategoryField id="doc-cat" value={category} onChange={pickCategory} />
          </div>
        </div>
        <div>
          <label className="td-lab" htmlFor="doc-notes">
            Details
          </label>
          <textarea id="doc-notes" rows={2} maxLength={400} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Coach C4, seats 21 to 24" className="td-wf" />
        </div>

        {mine && (
          <div>
            <p className="td-lab">Who can see it</p>
            <div className="pp-tabs" role="group" aria-label="Who can see it">
              <button type="button" aria-pressed={visibility === "shared"} onClick={() => setVisibility("shared")}>
                {who ? who.trim().split(/\s+/)[0] : "Everyone"}
              </button>
              <button type="button" aria-pressed={visibility === "private"} onClick={() => setVisibility("private")}>
                Only you
              </button>
            </div>
            {who && visibility === "shared" && <p className="td-hint mt-2">{whoRuns(trip).replace(/^t/, "T")} can see it too.</p>}
          </div>
        )}

        {doc && mayDelete && (
          <button type="button" onClick={remove} className="td-o td-o-red">
            <Icon name="trash" className="w-5 h-5" strokeWidth={1.9} />
            <span>Delete this paper</span>
          </button>
        )}
      </form>
    </Sheet>
  );
}

"use client";

import { notifyTrip } from "@/lib/push";
import { useState, type FormEvent } from "react";
import { forgetBlobUrl } from "@/lib/hooks";
import { STATUS_LABEL, bookingStatus, statusPatch, ticketTitles } from "@/lib/bookings";
import { newId } from "@/lib/ids";
import { formatBytes } from "@/lib/money";
import { dayOfStop, deleteDoc } from "@/lib/ops";
import { mayDeleteDoc } from "@/lib/whose";
import { repo } from "@/lib/repo";
import { BOOKING_STATUSES, type BookingStatus, type DocFile, type DocVisibility, type TripDoc, type VaultCategory } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { Segmented } from "../ui/Segmented";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";
import { VaultCategoryField } from "./CategoryPicker";
import { StopPickerField } from "./StopPicker";
import { useTripData } from "./TripContext";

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

export function fileKind(f: Pick<DocFile, "mime"> | null | undefined, category?: VaultCategory): "PDF" | "IMG" | "ID" | "REF" {
  if (category === "Personal IDs") return "ID";
  if (!f) return "REF";
  if (f.mime === "application/pdf") return "PDF";
  if (f.mime.startsWith("image/")) return "IMG";
  return "PDF";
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
      toast("Switched to Private (only you) for personal IDs");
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
      toast(doc ? "Document updated" : count > 1 ? `Added ${count} documents · saved for offline` : `Added “${saved.title}” · saved for offline`);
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
    if (ok.length < picked.length) toast(picked.length === 1 ? `That file is ${formatBytes(picked[0].size)} — keep vault files under 25 MB` : `${picked.length - ok.length} of those files are over 25 MB and were left out`);
    if (!ok.length) return;
    // An existing document holds one file; a new one can take several
    setNewFiles((cur) => (doc ? [ok[0]] : [...cur, ...ok].slice(0, 10)));
    setDropFile(false);
    if (!title.trim()) setTitle(ok[0].name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " "));
  }

  return (
    <Sheet
      open
      guard
      onClose={onClose}
      title={
        <span>
          <span className="block">{doc ? "Edit document" : preset?.forName ? `Tickets for ${preset.forName}` : "Add a document"}</span>
          <span className="block t-label text-muted mt-0.5">{preset?.forName ? "Only they and you see these in the app" : "Opens without signal · links to your plan"}</span>
        </span>
      }
      footer={
        <button type="submit" form="doc-form" disabled={busy || !title.trim()} className={primaryBtn}>
          {busy ? "Saving…" : doc ? "Save changes" : "Save to the Vault"}
        </button>
      }
    >
      <form id="doc-form" onSubmit={save} className="space-y-3.5">
        {shown.length > 0 && (
          <div className="space-y-2">
            {shown.map((f) => {
              const kind = fileKind({ mime: f.mime });
              return (
                <div key={`${f.name}-${f.at}`} className="rounded-2xl px-3.5 py-2.5 bg-success-tint border border-success-line flex items-center justify-between gap-2 animate-fade-up [animation-duration:0.15s]">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={cn("w-8 h-8 rounded-xl text-white t-label font-semibold flex items-center justify-center shrink-0", kind === "IMG" ? "bg-sky-500" : "bg-danger-solid")}>{kind === "IMG" ? "IMG" : "PDF"}</span>
                    <span className="min-w-0">
                      <span className="block t-label font-semibold text-ink truncate">{f.name}</span>
                      <span className="block t-label font-semibold text-success">
                        {formatBytes(f.bytes)} · {f.fresh ? "Saved offline" : "Saved on this device"}
                      </span>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (f.fresh) setNewFiles((cur) => cur.filter((_, i) => i !== f.at));
                      else setDropFile(true);
                    }}
                    aria-label={`Remove ${f.name}`}
                    className="min-h-11 -my-2 t-label font-semibold text-muted hover:text-danger px-1.5 shrink-0"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
            {newFiles.length > 1 && <p className="t-label text-muted px-1">Each file is saved as its own document, named “{title.trim() || "…"} 1/{newFiles.length}” and so on.</p>}
          </div>
        )}
        {(shown.length === 0 || (!doc && newFiles.length > 0 && newFiles.length < 10)) && (
          <label className={cn("w-full px-4 rounded-2xl border-2 border-dashed border-orbit-300 bg-orbit-50/50 hover:bg-orbit-50 text-orbit-600 t-label font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition", shown.length ? "min-h-11" : "py-3")}>
            <input type="file" accept="application/pdf,image/*" multiple={!doc} className="sr-only" onChange={(e) => { pickFiles(e.target.files); e.target.value = ""; }} />
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.5} />
            <span>{shown.length ? "Add another file" : doc ? "Upload PDF or Image from Device" : "Upload PDFs or Images from Device"}</span>
          </label>
        )}

        {forBooking && (
          <div className="bg-well rounded-2xl p-3 border border-line space-y-2">
            <div>
              <span className="block t-label font-semibold text-ink">Is “{forBooking.title}” fully booked now?</span>
              <span className="block t-label text-muted">Pick In progress if more tickets are still to come.</span>
            </div>
            <Segmented options={BOOKING_STATUSES.map((k) => ({ key: k, label: STATUS_LABEL[k] }))} value={mark} onChange={setMark} />
          </div>
        )}

        <div>
          <label className={labelCls} htmlFor="doc-title">
            Document Title
          </label>
          <input id="doc-title" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Rameshwaram Daiwik Hotel" className={inputCls} />
        </div>
        <div className="grid grid-cols-[1.15fr_0.85fr] gap-2.5">
          <div className="min-w-0">
            <label className={labelCls} htmlFor="doc-cat">
              Category
            </label>
            <VaultCategoryField id="doc-cat" value={category} onChange={pickCategory} />
          </div>
          <div className="min-w-0">
            <label className={labelCls} htmlFor="doc-ref">
              Booking Ref / PNR
            </label>
            <input id="doc-ref" maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g., TTD-8841" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={cn(inputCls, "px-3")} />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="doc-stop">
            Link to a day or stop
          </label>
          <StopPickerField id="doc-stop" value={stopId} onChange={setStopId} />
        </div>
        <div>
          <label className={labelCls} htmlFor="doc-notes">
            Details (slot, rooms, seats, validity)
          </label>
          <textarea id="doc-notes" rows={2} maxLength={400} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g., 9:00 AM slot · 4 devotees" className={cn(inputCls, "resize-none")} />
        </div>

        {mine && (
          <div className="bg-well rounded-2xl p-3 border border-line space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="t-label font-semibold text-ink">Visibility</span>
              <span className="t-label text-muted">{visibility === "private" ? "Only visible on your account" : "Visible to everyone on the trip"}</span>
            </div>
            <Segmented
              options={[
                { key: "shared", label: "Shared with group" },
                {
                  key: "private",
                  label: (
                    <>
                      <Icon name="lock" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                      Private (only you)
                    </>
                  ),
                },
              ]}
              value={visibility}
              onChange={setVisibility}
            />
          </div>
        )}

        {doc && mayDelete && (
          <button type="button" onClick={remove} className="w-full py-2 t-label font-semibold text-danger">
            Delete document
          </button>
        )}
      </form>
    </Sheet>
  );
}

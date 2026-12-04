"use client";

import { useState, type FormEvent } from "react";
import { forgetBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { formatBytes } from "@/lib/money";
import { dayOfStop, deleteDoc } from "@/lib/ops";
import { repo } from "@/lib/repo";
import type { DocFile, DocVisibility, TripDoc, VaultCategory } from "@/lib/types";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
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
  const [newFile, setNewFile] = useState<File | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const currentFile = dropFile ? null : doc?.file ?? null;
  const mine = !doc || doc.createdBy === user.id;

  async function discardBlob(f: DocFile | null | undefined) {
    if (!f) return;
    await repo().deleteBlob(f.blobKey);
    forgetBlobUrl(f.blobKey);
  }

  function pickCategory(c: VaultCategory) {
    setCategory(c);
    if (c === "Personal IDs" && visibility !== "private") {
      setVisibility("private");
      toast("🔒 Auto-switched to Private (Only Me) for Personal IDs");
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const id = doc?.id ?? newId();
      let file: DocFile | null = currentFile;
      if (dropFile || newFile) await discardBlob(doc?.file);
      if (newFile) {
        const blobKey = `doc-${trip.id}-${id}-${Date.now().toString(36)}`;
        // Tickets keep their original bytes: gate scanners need the QR sharp.
        await repo().putBlob(blobKey, newFile);
        file = { blobKey, name: newFile.name, mime: newFile.type || "application/octet-stream", bytes: newFile.size };
      }
      const data = {
        title: title.trim(),
        category,
        code: code.trim().toUpperCase(),
        stopId: stopId || null,
        day: stopId ? dayOfStop(trip, stopId) : doc?.stopId ? null : doc?.day ?? null,
        details: details.trim(),
        file,
        visibility,
      };
      let saved: TripDoc;
      if (doc) {
        await repo().update(trip.id, "docs", doc.id, data);
        saved = { ...doc, ...data };
      } else {
        saved = { ...data, id, tripId: trip.id, createdAt: Date.now(), createdBy: user.id };
        await repo().add(trip.id, "docs", saved);
      }
      if (preset?.bookingId) await repo().update(trip.id, "bookings", preset.bookingId, { docId: id, booked: true });
      else if (!doc && stopId) {
        // A doc for a stop that had an open booking ticks that booking off too.
        const open = bookings.find((b) => b.stopId === stopId && !b.docId && b.category === category);
        if (open) await repo().update(trip.id, "bookings", open.id, { docId: id, booked: true });
      }
      toast(doc ? "Document updated" : `Added “${saved.title}” • saved for offline`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toast(`Couldn't save: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!doc) return;
    const ok = await confirmAction({ title: "Delete document?", message: `“${doc.title}” and its file will be removed from this orbit.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    await deleteDoc(trip, doc, bookings);
    toast("Document removed from Vault");
    onClose();
  }

  const shownFile = newFile ? { name: newFile.name, bytes: newFile.size } : currentFile;

  const kind = shownFile ? fileKind({ mime: newFile ? newFile.type || "application/octet-stream" : currentFile?.mime ?? "" }) : null;

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">{doc ? "Edit Document" : "Add Document to Vault"}</span>
          <span className="block text-[11px] font-medium text-slate-400 tracking-normal mt-0.5">Saved on this device for offline gates • links to the itinerary</span>
        </span>
      }
      footer={
        <button type="submit" form="doc-form" disabled={busy || !title.trim()} className={primaryBtn}>
          {busy ? "Saving…" : doc ? "Save Changes" : "Save to Vault"}
        </button>
      }
    >
      <form id="doc-form" onSubmit={save} className="space-y-3.5">
        {shownFile ? (
          <div className="rounded-2xl px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 animate-fade-up [animation-duration:0.15s]">
            <span className="flex items-center gap-2.5 min-w-0">
              <span className={cn("w-8 h-8 rounded-xl text-white text-[10px] font-extrabold flex items-center justify-center shrink-0", kind === "IMG" ? "bg-sky-500" : "bg-rose-500")}>{kind === "IMG" ? "IMG" : "PDF"}</span>
              <span className="min-w-0">
                <span className="block text-xs font-extrabold text-slate-900 truncate">{shownFile.name}</span>
                <span className="block text-[10px] font-semibold text-emerald-700">
                  {formatBytes(shownFile.bytes)} • {newFile ? "Cached Offline" : "Saved on this device"}
                </span>
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setNewFile(null);
                setDropFile(true);
              }}
              className="text-xs font-bold text-slate-400 hover:text-rose-600 px-1.5 py-1 shrink-0"
            >
              Remove
            </button>
          </div>
        ) : (
          <label className="w-full py-3 px-4 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-50 text-indigo-600 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition">
            <input
              type="file"
              accept="application/pdf,image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (f.size > MAX_FILE_BYTES) {
                  toast(`That file is ${formatBytes(f.size)} — keep vault files under 25 MB`);
                  return;
                }
                setNewFile(f);
                setDropFile(false);
                if (!title.trim()) setTitle(f.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " "));
              }}
            />
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.5} />
            <span>Upload PDF or Image from Device</span>
          </label>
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
            <input id="doc-ref" maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g., TTD-8841" autoCapitalize="characters" className={cn(inputCls, "uppercase placeholder:normal-case px-3")} />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="doc-stop">
            Link to Itinerary Day & Stop
          </label>
          <StopPickerField id="doc-stop" value={stopId} onChange={setStopId} />
        </div>
        <div>
          <label className={labelCls} htmlFor="doc-notes">
            Details (slot, rooms, seats, validity)
          </label>
          <textarea id="doc-notes" rows={2} maxLength={400} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g., 9:00 AM slot • 4 devotees" className={cn(inputCls, "resize-none")} />
        </div>

        {mine && (
          <div className="bg-slate-50/90 rounded-2xl p-3 border border-slate-200/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-800">Visibility</span>
              <span className="text-[11px] font-medium text-slate-400">{visibility === "private" ? "Only visible on your account" : "Visible to the orbit group"}</span>
            </div>
            <div className="grid grid-cols-2 bg-slate-200/70 p-0.5 rounded-xl text-xs font-bold">
              <button type="button" onClick={() => setVisibility("shared")} aria-pressed={visibility === "shared"} className={cn("py-1.5 rounded-lg transition", visibility === "shared" ? "bg-white text-indigo-600 shadow-xs" : "text-slate-500")}>
                Shared with Orbit
              </button>
              <button type="button" onClick={() => setVisibility("private")} aria-pressed={visibility === "private"} className={cn("py-1.5 rounded-lg transition", visibility === "private" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-500")}>
                🔒 Private (Only Me)
              </button>
            </div>
          </div>
        )}

        {doc && (
          <button type="button" onClick={remove} className="w-full py-2 text-xs font-bold text-rose-600">
            Delete document
          </button>
        )}
      </form>
    </Sheet>
  );
}

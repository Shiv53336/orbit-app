"use client";

import { useState, type FormEvent } from "react";
import { tripPhase } from "@/lib/dates";
import { forgetBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { formatBytes } from "@/lib/money";
import { repo } from "@/lib/repo";
import { DOC_TYPES, type DocFile, type DocType, type TripDoc } from "@/lib/types";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { copyRef, docFileLabel, docTag, DocPreview } from "./DocPreview";
import { useTripData } from "./TripContext";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function VaultTab() {
  const { docs } = useTripData();
  const [edit, setEdit] = useState<TripDoc | "new" | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = docs.find((d) => d.id === previewId) ?? null;

  const sorted = [...docs].sort((a, b) => (a.day ?? 999) - (b.day ?? 999) || a.createdAt - b.createdAt);
  const withFiles = docs.filter((d) => d.file).length;

  return (
    <>
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Icon name="shield" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-emerald-900">Offline Cached</h4>
            <p className="text-[11px] text-emerald-700">
              {docs.length} document{docs.length === 1 ? "" : "s"}
              {withFiles ? ` • ${withFiles} file${withFiles === 1 ? "" : "s"}` : ""} on this device — no signal needed
            </p>
          </div>
        </div>
        <button type="button" onClick={() => setEdit("new")} className="px-3 py-2 rounded-xl bg-orbit-600 hover:bg-orbit-700 text-white text-xs font-bold shrink-0 transition">
          + Add Doc
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="text-center py-10 text-xs text-slate-400 space-y-1">
          <p>No documents added yet.</p>
          <p>Save tickets, hotel vouchers and permits here before you lose signal.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map((doc) => (
            <div key={doc.id} className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <button type="button" onClick={() => setPreviewId(doc.id)} className="text-left min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-orbit-50 text-orbit-700">{docTag(doc)}</span>
                    <span className="text-[10px] font-bold text-emerald-700">✓ Offline</span>
                    {doc.file && <Icon name="paperclip" className="w-3 h-3 text-slate-400" />}
                  </span>
                  <span className="block text-xs font-bold text-slate-800 mt-1.5 truncate">{doc.title}</span>
                  <span className="block text-[11px] text-slate-400 truncate">
                    {doc.code ? `Ref: ${doc.code} • ` : ""}
                    {docFileLabel(doc)}
                  </span>
                </button>
                {doc.code && (
                  <button
                    type="button"
                    onClick={() => copyRef(doc.code)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-orbit-100 hover:text-orbit-700 text-slate-700 text-[11px] font-bold shrink-0 transition"
                  >
                    Copy Ref
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <DocPreview
        doc={preview}
        onClose={() => setPreviewId(null)}
        onEdit={(d) => {
          setPreviewId(null);
          setEdit(d);
        }}
      />
      {edit && <DocSheet key={edit === "new" ? "new" : edit.id} doc={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function DocSheet({ doc, onClose }: { doc: TripDoc | null; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [title, setTitle] = useState(doc?.title ?? "");
  const [type, setType] = useState<DocType>(doc?.type ?? "Ticket");
  const [day, setDay] = useState(() => {
    if (doc) return doc.day ? String(doc.day) : "";
    const p = tripPhase(trip, new Date());
    return String(p.phase === "live" ? p.day : 1);
  });
  const [code, setCode] = useState(doc?.code ?? "");
  const [details, setDetails] = useState(doc?.details ?? "");
  const [newFile, setNewFile] = useState<File | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const [busy, setBusy] = useState(false);

  const currentFile = dropFile ? null : doc?.file ?? null;

  async function discardBlob(f: DocFile | null | undefined) {
    if (!f) return;
    await repo().deleteBlob(f.blobKey);
    forgetBlobUrl(f.blobKey);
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
        await repo().putBlob(blobKey, newFile);
        file = { blobKey, name: newFile.name, mime: newFile.type || "application/octet-stream", bytes: newFile.size };
      }
      const data = { title: title.trim(), type, day: day ? Number(day) : null, code: code.trim().toUpperCase(), details: details.trim(), file };
      if (doc) await repo().update(trip.id, "docs", doc.id, data);
      else await repo().add(trip.id, "docs", { ...data, id, tripId: trip.id, createdAt: Date.now(), createdBy: user.id });
      toast(doc ? "Document updated" : "Document saved & cached offline");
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
    await repo().remove(trip.id, "docs", doc.id);
    await discardBlob(doc.file);
    if (trip.days.some((d) => d.stops.some((s) => s.docId === doc.id))) {
      await repo().updateTrip(trip.id, { days: trip.days.map((d) => ({ ...d, stops: d.stops.map((s) => (s.docId === doc.id ? { ...s, docId: null } : s)) })) });
    }
    toast("Document deleted");
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={doc ? "Edit Document" : "Add Offline Document"}>
      <form onSubmit={save} className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="doc-title">
            Document Title
          </label>
          <input id="doc-title" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Vande Bharat E-Ticket" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="doc-type">
              Type
            </label>
            <select id="doc-type" value={type} onChange={(e) => setType(e.target.value as DocType)} className={selectCls}>
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="doc-day">
              Linked Day
            </label>
            <select id="doc-day" value={day} onChange={(e) => setDay(e.target.value)} className={selectCls}>
              <option value="">Whole trip</option>
              {trip.days.map((_, i) => (
                <option key={i} value={i + 1}>
                  Day {i + 1}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="doc-code">
            PNR / Booking Code
          </label>
          <input id="doc-code" maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g., PNR-48291" autoCapitalize="characters" className={`${inputCls} uppercase`} />
        </div>
        <div>
          <label className={labelCls} htmlFor="doc-notes">
            Notes (seats, timings, what to carry)
          </label>
          <textarea id="doc-notes" rows={2} maxLength={400} value={details} onChange={(e) => setDetails(e.target.value)} className={`${inputCls} resize-none`} />
        </div>

        <div className="rounded-xl border border-dashed border-slate-300 p-3 space-y-2">
          {newFile ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-semibold text-slate-700">
                📎 {newFile.name} • {formatBytes(newFile.size)}
              </span>
              <button type="button" onClick={() => setNewFile(null)} className="text-rose-600 font-bold shrink-0">
                Remove
              </button>
            </div>
          ) : currentFile ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-semibold text-slate-700">
                📎 {currentFile.name} • {formatBytes(currentFile.bytes)}
              </span>
              <button type="button" onClick={() => setDropFile(true)} className="text-rose-600 font-bold shrink-0">
                Remove
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">Attach the PDF or a screenshot so it opens with no signal.</p>
          )}
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orbit-50 hover:bg-orbit-100 text-orbit-700 text-xs font-bold">
            <Icon name="paperclip" className="w-3.5 h-3.5" />
            {newFile || currentFile ? "Replace file" : "Attach PDF / image"}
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
              }}
            />
          </label>
        </div>

        <button type="submit" disabled={busy || !title.trim()} className={primaryBtn}>
          {doc ? "Save Changes" : "Save & Cache Offline"}
        </button>
        {doc && (
          <button type="button" onClick={remove} className="w-full py-2 text-xs font-bold text-rose-600">
            Delete document
          </button>
        )}
      </form>
    </Sheet>
  );
}

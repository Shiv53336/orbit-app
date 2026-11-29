"use client";

import { copyText } from "@/lib/clipboard";
import { useBlobUrl } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { isNative, saveFile } from "@/lib/native";
import { repo } from "@/lib/repo";
import { TRIP_THEME } from "@/lib/theme";
import type { TripDoc } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { CenterModal, CloseButton } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { useTripData } from "./TripContext";

export function docTag(doc: TripDoc): string {
  return doc.day ? `Day ${doc.day} • ${doc.type}` : doc.type;
}

export function docFileLabel(doc: TripDoc): string {
  if (!doc.file) return "No file attached";
  const kind = doc.file.mime === "application/pdf" ? "PDF" : doc.file.mime.startsWith("image/") ? "Image" : "File";
  return `${kind} ${formatBytes(doc.file.bytes)}`;
}

export async function copyRef(code: string) {
  if (!code) return;
  toast((await copyText(code)) ? `Copied ${code}` : code);
}

export function DocPreview({ doc, onClose, onEdit }: { doc: TripDoc | null; onClose: () => void; onEdit?: (doc: TripDoc) => void }) {
  const { trip } = useTripData();
  const fileUrl = useBlobUrl(doc?.file?.blobKey);
  const native = isNative();

  async function openNative(d: TripDoc) {
    if (!d.file) return;
    const blob = await repo().getBlob(d.file.blobKey);
    if (!blob) {
      toast("File not found on this device");
      return;
    }
    if ((await saveFile(blob, d.file.name, d.title)) === "failed") toast("Couldn't open this file");
  }

  return (
    <CenterModal open={!!doc} onClose={onClose}>
      {doc && (
        <>
          <div className={cn("bg-linear-to-r text-white p-4 flex items-start justify-between gap-3", TRIP_THEME[trip.theme].gradient)}>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase bg-white/20 px-2 py-0.5 rounded-full">{docTag(doc)}</span>
              <h3 className="text-sm font-bold mt-1.5 leading-snug">{doc.title}</h3>
            </div>
            <CloseButton onClick={onClose} dark />
          </div>
          <div className="p-5 space-y-4">
            <div className="bg-slate-50 rounded-2xl p-4 border border-dashed border-slate-300 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500">PNR / Ref Code</span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm font-extrabold tracking-widest text-slate-900 truncate">{doc.code || "—"}</span>
                  {doc.code && (
                    <button type="button" onClick={() => copyRef(doc.code)} className="px-2 py-1 rounded-lg bg-orbit-100 text-orbit-700 text-[10px] font-bold">
                      Copy
                    </button>
                  )}
                </div>
              </div>
              <div className="h-px bg-slate-200" />
              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">{doc.details || "No notes added."}</p>
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700">
                <span>✓ Saved on this device</span>
                <span className="text-slate-400">{docFileLabel(doc)}</span>
              </div>
            </div>

            {doc.file && fileUrl && !native && (
              <div className="grid grid-cols-2 gap-2">
                <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="py-2.5 rounded-xl bg-orbit-600 hover:bg-orbit-700 text-white font-bold text-xs flex items-center justify-center gap-1.5">
                  <Icon name="external" className="w-3.5 h-3.5" /> Open file
                </a>
                <a href={fileUrl} download={doc.file.name} className="py-2.5 rounded-xl bg-orbit-50 hover:bg-orbit-100 text-orbit-700 font-bold text-xs flex items-center justify-center gap-1.5">
                  <Icon name="download" className="w-3.5 h-3.5" /> Download
                </a>
              </div>
            )}
            {doc.file && native && (
              <button type="button" onClick={() => openNative(doc)} className="w-full py-2.5 rounded-xl bg-orbit-600 hover:bg-orbit-700 text-white font-bold text-xs flex items-center justify-center gap-1.5">
                <Icon name="share" className="w-3.5 h-3.5" /> Open / Save / Share file
              </button>
            )}

            <div className={cn("grid gap-2", onEdit ? "grid-cols-2" : "grid-cols-1")}>
              {onEdit && (
                <button type="button" onClick={() => onEdit(doc)} className="py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs">
                  Edit
                </button>
              )}
              <button type="button" onClick={onClose} className="py-3 rounded-2xl bg-slate-900 text-white font-bold text-xs">
                Close
              </button>
            </div>
          </div>
        </>
      )}
    </CenterModal>
  );
}

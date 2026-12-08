"use client";

import { useEffect, useRef, useState } from "react";
import { shareOrCopy } from "@/lib/clipboard";
import { fmtTime } from "@/lib/dates";
import { useBlobUrl } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { isNative, saveFile, shareFiles } from "@/lib/native";
import { deleteDoc } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { VAULT_STYLE, vaultCategoryLabel } from "@/lib/theme";
import type { TripDoc } from "@/lib/types";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Overlay } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { copyWithToast } from "./actions";
import { useStopIndex } from "./parts";
import { ReportSheet } from "../safety/ReportSheet";
import { useTripData } from "./TripContext";

type WakeLockSentinelLike = { release: () => Promise<void> };

/** Keeps the screen on while a ticket is up for scanning (Screen Wake Lock API). */
function useWakeLock(on: boolean) {
  const lock = useRef<WakeLockSentinelLike | null>(null);
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } };
    if (!on || !nav.wakeLock) return;
    let alive = true;
    nav.wakeLock
      .request("screen")
      .then((l) => {
        if (alive) lock.current = l;
        else l.release();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      lock.current?.release().catch(() => undefined);
      lock.current = null;
    };
  }, [on]);
}

/**
 * Gate-ready viewer: the ticket full screen, "Boost" flips to a white,
 * max-contrast page and keeps the screen awake for the scanner.
 */
export function DocViewer({
  doc,
  onClose,
  onOpenStop,
  onEdit,
  onImport,
}: {
  doc: TripDoc;
  onClose: () => void;
  onOpenStop?: (doc: TripDoc) => void;
  onEdit?: (doc: TripDoc) => void;
  /** PDFs: read the plan into the itinerary */
  onImport?: (doc: TripDoc) => void;
}) {
  const { trip, docs, bookings, user } = useTripData();
  const live = docs.find((d) => d.id === doc.id) ?? null;
  const d = live ?? doc;
  const stops = useStopIndex();
  const linked = d.stopId ? stops.get(d.stopId) : undefined;
  const fileUrl = useBlobUrl(d.file?.blobKey);
  const [boost, setBoost] = useState(false);
  const [warn, setWarn] = useState(false);
  const [reporting, setReporting] = useState(false);
  const isImage = d.file?.mime.startsWith("image/");
  const isPrivate = d.visibility === "private";
  useWakeLock(boost);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !reporting && onClose(); // the report sheet handles Escape / back itself
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, reporting]);

  useEffect(() => {
    if (!live) onClose();
  }, [live, onClose]);

  async function share(confirmed = false) {
    if (isPrivate && !confirmed) {
      setWarn(true);
      return;
    }
    setWarn(false);
    const text = [d.title, d.code && `Ref: ${d.code}`, linked && `For: Day ${linked.day} · ${linked.stop.place}`, d.details].filter(Boolean).join("\n");
    if (d.file) {
      const blob = await repo().getBlob(d.file.blobKey);
      if (!blob) {
        toast("File not found on this device");
        return;
      }
      const r = await shareFiles([{ blob, name: d.file.name }], d.title, text);
      if (r === "failed") toast("Couldn't share this file");
      return;
    }
    const r = await shareOrCopy({ title: d.title, text });
    if (r === "copied") toast("Ticket details copied");
  }

  async function openFile() {
    if (!d.file) return;
    if (!isNative() && fileUrl) {
      window.open(fileUrl, "_blank", "noopener");
      return;
    }
    const blob = await repo().getBlob(d.file.blobKey);
    if (!blob) {
      toast("File not found on this device");
      return;
    }
    if ((await saveFile(blob, d.file.name, d.title)) === "failed") toast("Couldn't open this file");
  }

  async function remove() {
    const ok = await confirmAction({ title: "Delete document?", message: `“${d.title}” will be removed from this trip${d.file ? " with its file" : ""}.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    await deleteDoc(trip, d, bookings);
    toast("Document removed from Vault");
    onClose();
  }

  const style = VAULT_STYLE[d.category] ?? VAULT_STYLE["Tickets & Darshan"];
  const band = isPrivate ? "bg-violet-600" : style.band;
  const holder = isPrivate ? `${user.name} (private — only you)` : trip.members.map((m) => m.name).join(", ");

  return (
    <Overlay>
      <div role="dialog" aria-modal="true" aria-label={d.title} className={cn("absolute inset-0 flex flex-col justify-between p-4 safe-top animate-fade-up [animation-duration:0.15s] transition-colors", boost ? "bg-white" : "bg-obsidian/[0.97]")}>
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={onClose} aria-label="Close" className={cn("w-11 h-11 rounded-full flex items-center justify-center transition shrink-0", boost ? "bg-paper-well text-paper-ink" : "bg-white/15 hover:bg-white/25 text-white")}>
              <Icon name="x" className="w-5 h-5" />
            </button>
            <p className={cn("text-xs font-extrabold truncate flex-1 text-center", boost ? "text-paper-ink" : "text-white")}>{d.title}</p>
            {onEdit && d.createdBy === user.id ? (
              <button type="button" onClick={() => onEdit(d)} aria-label="Edit document" className={cn("w-11 h-11 rounded-full flex items-center justify-center shrink-0", boost ? "bg-paper-well text-paper-ink" : "bg-white/15 text-white")}>
                <Icon name="pencil" className="w-3.5 h-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setBoost((b) => !b)}
              aria-pressed={boost}
              className={cn("min-h-11 px-3.5 rounded-full text-xs font-extrabold shrink-0 transition inline-flex items-center gap-1.5", boost ? "bg-gold-400 text-ongold shadow-sm" : "bg-gold-400/30 text-gold-400 border border-gold-400/50")}
            >
              <Icon name="sun" className="w-4 h-4" />
              {boost ? "Gate mode" : "Boost"}
            </button>
          </div>
          {boost && <div className="rounded-xl py-1.5 px-3 bg-gold-100 text-gold-800 border border-gold-200 text-xs font-extrabold text-center">Max contrast · screen stays on · turn brightness up for the scanner</div>}
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center py-3 overflow-y-auto no-scrollbar">
          {isImage && fileUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl} alt={d.title} className="max-w-full max-h-full rounded-2xl object-contain bg-paper shadow-2xl" />
          ) : (
            <div className="w-full rounded-2xl overflow-hidden shadow-2xl border border-white/20 bg-white">
              <div className={cn("px-5 py-4 text-white", band)}>
                <p className="t-eyebrow text-white/80">
                  <Icon name={style.icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                  {vaultCategoryLabel(d.category)}
                  {d.file ? ` · ${d.file.mime === "application/pdf" ? "PDF" : "File"}` : ""}
                </p>
                <p className="text-base font-extrabold leading-snug mt-1">{d.title}</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <p className="t-eyebrow text-paper-muted">Booking Ref / ID</p>
                    <p className="text-base font-extrabold tracking-wide text-paper-ink break-words">{d.code || "—"}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="t-eyebrow text-paper-muted">Linked stop</p>
                    <p className="text-xs font-bold text-paper-ink">{linked ? `Day ${linked.day} · ${linked.stop.place}` : "Whole trip"}</p>
                    {linked && <p className="text-xs text-paper-muted">{fmtTime(linked.stop.time)}</p>}
                  </div>
                </div>
                {d.details && (
                  <div>
                    <p className="t-eyebrow text-paper-muted">Schedule / Details</p>
                    <p className="text-xs font-semibold text-paper-ink whitespace-pre-line">{d.details}</p>
                  </div>
                )}
                <div>
                  <p className="t-eyebrow text-paper-muted">{isPrivate ? "Holder" : "Travelers"}</p>
                  <p className="text-xs font-semibold text-paper-ink">{holder}</p>
                </div>
                {d.file && (
                  <button type="button" onClick={openFile} className="w-full py-2.5 rounded-xl bg-orbit-600 hover:bg-primary-hover text-white text-xs font-extrabold flex items-center justify-center gap-1.5">
                    <Icon name="external" className="w-3.5 h-3.5" /> Open {d.file.mime === "application/pdf" ? "PDF" : "file"} · {formatBytes(d.file.bytes)}
                  </button>
                )}
                {d.file?.mime === "application/pdf" && onImport && (
                  <button type="button" onClick={() => onImport(d)} className="w-full py-2.5 rounded-xl bg-orbit-50 hover:bg-orbit-100 text-orbit-700 border border-orbit-200 text-xs font-extrabold flex items-center justify-center gap-1.5">
                    <Icon name="sparkles" className="w-4 h-4" />
                    Import to itinerary
                  </button>
                )}
                <p className="pt-3 border-t border-dashed border-paper-line text-xs font-bold text-paper-success flex items-center justify-center gap-1.5">
                  <Icon name="cloudCheck" className="w-4 h-4" />
                  Saved on this device · opens with no signal
                </p>
              </div>
            </div>
          )}
        </div>

        <div className={cn("rounded-2xl p-2.5 space-y-2 mb-[env(safe-area-inset-bottom)]", boost ? "bg-hero" : "bg-hero/90 border border-white/15")}>
          {isImage && (d.code || linked) && (
            <p className="text-xs font-bold text-white/90 text-center truncate px-1">
              {d.code && <span className="tracking-wider">{d.code}</span>}
              {d.code && linked && " · "}
              {linked && `Day ${linked.day} · ${linked.stop.place}`}
            </p>
          )}
          {warn && (
            <div className="rounded-xl p-2.5 bg-violet-600/90 text-white text-xs flex items-center justify-between gap-2">
              <span className="font-bold inline-flex items-center gap-1.5">
                <Icon name="lock" className="w-3.5 h-3.5" />
                Private document — share anyway?
              </span>
              <div className="flex gap-1.5 shrink-0">
                <button type="button" onClick={() => setWarn(false)} className="min-h-10 px-3 rounded-lg bg-white/20 text-xs font-bold">
                  Cancel
                </button>
                <button type="button" onClick={() => share(true)} className="min-h-10 px-3 rounded-lg bg-white text-violet-900 text-xs font-extrabold">
                  Share
                </button>
              </div>
            </div>
          )}
          <div className={cn("grid gap-1.5", onOpenStop ? "grid-cols-4" : "grid-cols-3")}>
            <button type="button" disabled={!d.code} onClick={() => copyWithToast(d.code)} className="py-2 px-1 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-45 text-white text-xs font-extrabold transition truncate">
              Copy ref
            </button>
            {onOpenStop && (
              <button type="button" onClick={() => onOpenStop(d)} className="py-2 px-1 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold transition truncate">
                <Icon name="link" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                Stop
              </button>
            )}
            <button type="button" onClick={() => share()} className="py-2 px-1 rounded-xl bg-orbit-600 hover:bg-orbit-500 text-white text-xs font-extrabold transition truncate">
              Share
            </button>
            <button type="button" onClick={remove} className="py-2 px-1 rounded-xl bg-danger-bright/25 hover:bg-danger-bright/40 text-danger-bright text-xs font-extrabold transition truncate">
              Delete
            </button>
          </div>
          {d.createdBy !== user.id && (
            <button type="button" onClick={() => setReporting(true)} className="w-full min-h-9 text-xs font-bold text-white/80 underline underline-offset-2 inline-flex items-center justify-center gap-1.5">
              <Icon name="flag" className="w-3.5 h-3.5" />
              Report this document
            </button>
          )}
        </div>
      </div>
      {reporting && (
        <ReportSheet
          target={{ kind: "document", tripId: trip.id, targetId: d.id, targetUserId: d.createdBy, targetName: trip.members.find((m) => m.userId === d.createdBy)?.name, summary: d.title, title: "Report this document" }}
          onClose={() => setReporting(false)}
          onSent={onClose}
        />
      )}
    </Overlay>
  );
}

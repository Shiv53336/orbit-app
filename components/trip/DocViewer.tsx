"use client";

import { useEffect, useRef, useState } from "react";
import { shareOrCopy } from "@/lib/clipboard";
import { fmtTime } from "@/lib/dates";
import { useBlobUrl } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { isNative, saveFile, shareFiles } from "@/lib/native";
import { deleteDoc } from "@/lib/ops";
import { mayDeleteDoc } from "@/lib/whose";
import { repo } from "@/lib/repo";
import { canShareText, shareLabel } from "@/lib/share";
import { VAULT_STYLE, vaultCategoryLabel } from "@/lib/theme";
import type { TripDoc } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Overlay } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { copyWithToast } from "./actions";
import { useOverlayStatusIcons, useStopIndex } from "./parts";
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
  // White icons over the dark viewer, dark ones while the screen is turned white for a scanner
  useOverlayStatusIcons(boost ? "dark" : "light");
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
      // The button says "Save" where this device does not share (lib/share.ts), so save there
      const r = canShareText() ? await shareFiles([{ blob, name: d.file.name }], d.title, text) : await saveFile(blob, d.file.name, d.title);
      if (r === "failed") toastError("Couldn't share this file");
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
    if ((await saveFile(blob, d.file.name, d.title)) === "failed") toastError("Couldn't open this file");
  }

  // A shared document: the person who added it, or whoever runs the trip. A private one is only ever its owner's.
  const mayDelete = isPrivate || mayDeleteDoc(trip, user.id, d);
  async function remove() {
    if (!mayDelete) return;
    const undo = await deleteDoc(trip, d, bookings);
    toast(`Removed “${d.title}”`, { label: "Undo", run: () => void undo() });
    onClose();
  }

  const style = VAULT_STYLE[d.category] ?? VAULT_STYLE["Tickets & Darshan"];
  const band = isPrivate ? "bg-violet-600" : style.band;
  const holder = isPrivate ? `${user.name} (private — only you)` : trip.members.map((m) => m.name).join(", ");

  return (
    <Overlay>
      <div role="dialog" aria-modal="true" aria-label={d.title} className={cn("absolute inset-0 flex flex-col justify-between p-4 pt-[calc(var(--safe-t)+1rem)] animate-fade-up [animation-duration:0.15s] transition-colors", boost ? "bg-white" : "bg-obsidian/[0.97]")}>
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={onClose} aria-label="Close" className={cn("w-11 h-11 rounded-full flex items-center justify-center transition shrink-0", boost ? "bg-paper-well text-paper-ink" : "bg-white/15 hover:bg-white/25 text-white")}>
              <Icon name="x" className="w-5 h-5" />
            </button>
            <p className={cn("t-label font-semibold truncate flex-1 text-center", boost ? "text-paper-ink" : "text-white")}>{d.title}</p>
            {onEdit && d.createdBy === user.id ? (
              <button type="button" onClick={() => onEdit(d)} aria-label="Edit document" className={cn("w-11 h-11 rounded-full flex items-center justify-center shrink-0", boost ? "bg-paper-well text-paper-ink" : "bg-white/15 text-white")}>
                <Icon name="pencil" className="w-3.5 h-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setBoost((b) => !b)}
              aria-pressed={boost}
              className={cn("min-h-11 px-3.5 rounded-full t-label font-semibold shrink-0 transition inline-flex items-center gap-1.5", boost ? "bg-gold-400 text-ongold shadow-sm" : "bg-gold-400/30 text-gold-400 border border-gold-400/50")}
            >
              <Icon name="sun" className="w-4 h-4" />
              {boost ? "Gate mode" : "Boost"}
            </button>
          </div>
          {boost && <div className="rounded-xl py-1.5 px-3 bg-gold-100 text-gold-800 border border-gold-200 t-label font-semibold text-center">Max contrast · screen stays on · turn brightness up for the scanner</div>}
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center py-3 overflow-y-auto no-scrollbar">
          {isImage && fileUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl} alt={d.title} className="max-w-full max-h-full rounded-2xl object-contain bg-paper shadow-2xl" />
          ) : (
            <div className="w-full rounded-2xl overflow-hidden shadow-2xl border border-white/20 bg-white">
              <div className={cn("px-5 py-4 text-white", band)}>
                <p className="t-label font-semibold text-white/80">
                  <Icon name={style.icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                  {vaultCategoryLabel(d.category)}
                  {d.file ? ` · ${d.file.mime === "application/pdf" ? "PDF" : "File"}` : ""}
                </p>
                <p className="t-title mt-1">{d.title}</p>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <p className="t-label font-semibold text-paper-muted">Booking ref / ID</p>
                    <p className="t-title text-paper-ink break-words">{d.code || "—"}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="t-label font-semibold text-paper-muted">Linked stop</p>
                    <p className="t-label font-semibold text-paper-ink">{linked ? `Day ${linked.day} · ${linked.stop.place}` : "Whole trip"}</p>
                    {linked && <p className="t-label text-paper-muted">{fmtTime(linked.stop.time)}</p>}
                  </div>
                </div>
                {d.details && (
                  <div>
                    <p className="t-label font-semibold text-paper-muted">Schedule / details</p>
                    <p className="t-label font-semibold text-paper-ink whitespace-pre-line">{d.details}</p>
                  </div>
                )}
                <div>
                  <p className="t-label font-semibold text-paper-muted">{isPrivate ? "Holder" : "Travelers"}</p>
                  <p className="t-label font-semibold text-paper-ink">{holder}</p>
                </div>
                {d.file && (
                  <button type="button" onClick={openFile} className={buttonCls({ variant: "primary", size: "md", full: true })}>
                    <Icon name="external" className="w-3.5 h-3.5" /> Open {d.file.mime === "application/pdf" ? "PDF" : "file"} · {formatBytes(d.file.bytes)}
                  </button>
                )}
                {d.file?.mime === "application/pdf" && onImport && (
                  <button type="button" onClick={() => onImport(d)} className="w-full py-2.5 rounded-xl bg-orbit-50 hover:bg-orbit-100 text-orbit-700 border border-orbit-200 t-label font-semibold flex items-center justify-center gap-1.5">
                    <Icon name="sparkles" className="w-4 h-4" />
                    Import to itinerary
                  </button>
                )}
                {/* Only said once the file is really on this phone (its local copy has loaded): a traveller at a gate with no signal relies on it */}
                {!d.file || fileUrl ? (
                  <p className="pt-3 border-t border-dashed border-paper-line t-label font-semibold text-paper-success flex items-center justify-center gap-1.5">
                    <Icon name="cloudCheck" className="w-4 h-4" />
                    Saved on this device · opens with no signal
                  </p>
                ) : (
                  <p role="status" className="pt-3 border-t border-dashed border-paper-line t-label font-semibold text-paper-muted flex items-center justify-center gap-1.5">
                    Not on this phone yet · stay connected until it is saved
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className={cn("rounded-2xl p-2.5 space-y-2 mb-[var(--safe-b)]", boost ? "bg-hero" : "bg-hero/90 border border-white/15")}>
          {isImage && (d.code || linked) && (
            <p className="t-label font-semibold text-white/90 text-center truncate px-1">
              {d.code && <span className="tracking-wider">{d.code}</span>}
              {d.code && linked && " · "}
              {linked && `Day ${linked.day} · ${linked.stop.place}`}
            </p>
          )}
          {warn && (
            <div className="rounded-xl p-2.5 bg-violet-600/90 text-white t-label flex items-center justify-between gap-2">
              <span className="font-semibold inline-flex items-center gap-1.5">
                <Icon name="lock" className="w-3.5 h-3.5" />
                Private document — share anyway?
              </span>
              <div className="flex gap-1.5 shrink-0">
                <button type="button" onClick={() => setWarn(false)} className="min-h-10 px-3 rounded-lg bg-white/20 t-label font-semibold">
                  Cancel
                </button>
                <button type="button" onClick={() => share(true)} className="min-h-10 px-3 rounded-lg bg-white text-violet-900 t-label font-semibold">
                  Share
                </button>
              </div>
            </div>
          )}
          <div className={cn("grid gap-1.5", ["grid-cols-2", "grid-cols-3", "grid-cols-4"][(onOpenStop ? 1 : 0) + (mayDelete ? 1 : 0)])}>
            <button type="button" disabled={!d.code} onClick={() => copyWithToast(d.code)} className="py-2 px-1 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-45 text-white t-label font-semibold transition truncate">
              Copy ref
            </button>
            {onOpenStop && (
              <button type="button" onClick={() => onOpenStop(d)} className="py-2 px-1 rounded-xl bg-white/15 hover:bg-white/25 text-white t-label font-semibold transition truncate">
                <Icon name="link" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                Stop
              </button>
            )}
            <button type="button" onClick={() => share()} className="py-2 px-1 rounded-xl bg-orbit-600 hover:bg-orbit-500 text-white t-label font-semibold transition truncate">
              {/* With no share sheet (a laptop browser) the file is saved, or the details are copied */}
              {shareLabel("Share", d.file ? "Save" : "Copy all")}
            </button>
            {mayDelete && (
              <button type="button" onClick={remove} className="py-2 px-1 rounded-xl bg-danger-bright/25 hover:bg-danger-bright/40 text-danger-bright t-label font-semibold transition truncate">
                Delete
              </button>
            )}
          </div>
          {d.createdBy !== user.id && (
            <button type="button" onClick={() => setReporting(true)} className="w-full min-h-9 t-label font-semibold text-white/80 underline underline-offset-2 inline-flex items-center justify-center gap-1.5">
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

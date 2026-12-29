"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { travellers } from "@/lib/agency";
import { shareOrCopy } from "@/lib/clipboard";
import { mapsPlaceUrl } from "@/lib/geo";
import { useBlobUrlState, useNow } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { isNative, saveFile, shareFiles } from "@/lib/native";
import { deleteDoc } from "@/lib/ops";
import { paperLook } from "@/lib/paperArt";
import { heicPicture } from "@/lib/paperFile";
import { codeName, maskCode, paperFacts, paperKind, paperState, paperWhen, seenBy, stayDays, stopOf, whoRuns } from "@/lib/papers";
import { mayDeleteDoc } from "@/lib/whose";
import { repo } from "@/lib/repo";
import { canShareText, shareLabel } from "@/lib/share";
import { aroundOf } from "@/lib/stopArt";
import { vaultCategoryLabel } from "@/lib/theme";
import type { TripDoc } from "@/lib/types";
import { Facts, PaperButton, RoundButton, paperBtn } from "../paper";
import { Icon, type IconName } from "../ui/Icon";
import { Overlay, useEscape } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { copyWithToast } from "./actions";
import { useOverlayStatusIcons } from "./parts";
import { shortPlace } from "./placeName";
import { ReportSheet } from "../safety/ReportSheet";
import "./todo/todo.css";
import { useTripData } from "./TripContext";
import { useShownStops } from "./useShownStops";
import { BigPicture, FitCode, PDF_PAGES, PaperIcon, spotOf, usePdfPages, type Spot } from "./vault/pictures";
import "./vault/vault.css";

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

/** A private number is covered again after this long, so it isn't left on the screen */
const SHOWN_MS = 10_000;

/** "Asha, Rohan and Meera"; past four, "Asha, Rohan and 5 more". */
function names(list: string[]): string {
  if (list.length < 2) return list[0] ?? "";
  const shown = list.length > 4 ? [...list.slice(0, 2), `${list.length - 2} more`] : list;
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

const Stamp = ({ state, line }: { state: "used" | "past" | null; line?: boolean }) => (
  <div className={cn("vt-stamp", line && "vt-stamp-line")} aria-hidden>
    {state === "used" ? "USED" : "PAST"}
  </div>
);

/** A picture this phone can't draw is turned into one it can, where the phone knows how (an iPhone's HEIC on Android). */
function useDrawn(blobKey: string | null): { url: string | null; failed: boolean; tryAgain: () => void } {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const tried = useRef(false);
  useEffect(() => {
    tried.current = false;
    setUrl(null);
    setFailed(false);
  }, [blobKey]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return {
    url,
    failed,
    tryAgain: () => {
      if (!blobKey || tried.current) return setFailed(true);
      tried.current = true;
      void repo()
        .getBlob(blobKey)
        .then((b) => (b ? heicPicture(b) : null))
        .catch(() => null)
        .then((b) => (b ? setUrl(URL.createObjectURL(b)) : setFailed(true)));
    },
  };
}

/** Where less of a tall ticket than this would show, it opens at its top, past its name: the code on it is mostly in the upper two thirds */
const ENOUGH = 2 / 3;

/**
 * One paper, held up to show at a gate or a front desk: its picture or its pages at the full width, its number, and
 * when it is for. "Bright" turns the whole screen white and keeps it awake for a scanner. A tap on the picture shows
 * it alone and bigger.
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
  const { trip, me, docs, bookings, user } = useTripData();
  const live = docs.find((d) => d.id === doc.id) ?? null;
  const d = live ?? doc;
  const stops = useShownStops();
  const now = useNow(60_000);
  const linked = stopOf(d, stops);
  const onPlan = !!d.stopId && stops.has(d.stopId);
  const { url: savedUrl, missing } = useBlobUrlState(d.file?.blobKey);
  const isImage = !!d.file?.mime.startsWith("image/");
  const isPdf = d.file?.mime === "application/pdf";
  const seen = useDrawn(isImage ? (d.file?.blobKey ?? null) : null);
  const fileUrl = seen.url ?? savedUrl;
  /** The file is here, and this phone can't draw it: an iPhone photo saved before Orbit turned them into JPEGs, or a damaged one */
  const unread = isImage && seen.failed;
  const pdf = usePdfPages(isPdf && fileUrl ? d.file!.blobKey : null);
  const [boost, setBoost] = useState(false);
  // White icons over the dark viewer, dark ones while the screen is turned white for a scanner
  useOverlayStatusIcons(boost ? "dark" : "light");
  const [big, setBig] = useState<{ src: string; alt: string; at: Spot } | null>(null);
  const [warn, setWarn] = useState(false);
  const [reporting, setReporting] = useState(false);
  const isPrivate = d.visibility === "private";
  useWakeLock(boost);
  useEscape(true, onClose);

  // A private number stays covered until its owner asks for it
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(false), SHOWN_MS);
    return () => clearTimeout(t);
  }, [shown]);

  // Focus comes in, so a screen reader starts here, and goes back to what opened it
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement;
    box.current?.focus({ preventScroll: true });
    return () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!live) onClose();
  }, [live, onClose]);

  // A tall screenshot would open with its code below the edge of a phone: start at the picture instead
  const scroll = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const place = useCallback((img: HTMLImageElement) => {
    const area = scroll.current;
    if (!area || placed.current) return;
    placed.current = true;
    const a = area.getBoundingClientRect();
    const p = img.getBoundingClientRect();
    if ((a.bottom - p.top) / p.height < ENOUGH) area.scrollTop += (area.querySelector(".vt-hint") ?? img).getBoundingClientRect().top - a.top;
  }, []);

  // Its name has scrolled away: the bar says it instead, as on the trip's own pages
  const name = useRef<HTMLHeadingElement>(null);
  const [named, setNamed] = useState(false);
  useEffect(() => {
    if (!name.current || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setNamed(!e.isIntersecting), { root: scroll.current });
    io.observe(name.current);
    return () => io.disconnect();
  }, []);

  async function share(confirmed = false) {
    if (isPrivate && !confirmed) {
      setWarn(true);
      return;
    }
    setWarn(false);
    const text = [d.title, d.code && `Ref: ${d.code}`, linked && `For: ${[`Day ${linked.day}`, linked.stop.place].filter(Boolean).join(" · ")}`, ...paperFacts(trip, { ...d, category: "Other" }, linked, now).flatMap((f) => (f.label === "Time" ? [] : [`${f.label}: ${f.value}`])), d.details].filter(Boolean).join("\n");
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

  // Whoever added it says who can see it: everyone, or for an agency's ticket the one traveller it is for
  const forMember = d.forMemberId ? trip.members.find((m) => m.id === d.forMemberId) : undefined;
  const forOne = d.forMemberId ? (forMember?.name ?? "One traveller") : null;
  const mine = d.createdBy === user.id;
  const others = travellers(trip).filter((m) => m.id !== me.id).map((m) => m.name.trim().split(/\s+/)[0]);
  async function setShared(on: boolean) {
    const visibility = on ? "shared" : "private";
    await repo().update(trip.id, "docs", d.id, { visibility });
    toast(on ? `${forOne ?? "Everyone on the trip"} can see it` : "Only you can see it", { label: "Undo", run: () => void repo().update(trip.id, "docs", d.id, { visibility: d.visibility }) });
  }

  const kind = paperKind(d);
  const state = paperState(trip, d, linked, now);
  const look = paperLook(d, linked?.stop, aroundOf(trip, d.stopId ?? d.day ?? undefined));
  const stay = stayDays(trip, d, linked);
  const when = paperWhen(trip, d, linked, now);
  const under = when || (isPrivate ? "Only you can open it" : d.category === "Other" ? "" : vaultCategoryLabel(d.category));
  const what = codeName(d, linked?.stop);
  const code = isPrivate && !shown ? maskCode(d.code) : d.code;
  // The picture says the most; with none, the number is what gets shown
  const pictured = (isImage && !!fileUrl && !unread) || pdf.pages.length > 0;
  const say = state === "used" ? "This one has been used" : state ? (stay || d.category === "Hotels & Stays" ? "This stay is over" : "Its day has passed") : d.category === "Hotels & Stays" ? (pictured ? "Show this at the front desk" : d.code ? "Read this out at the front desk" : "") : d.category === "Tickets & Darshan" && (pictured || d.code) ? "Show this at the gate" : "";
  const own = paperFacts(trip, d, linked, now);
  const facts = [...own, ...(!stay && linked?.stop.place && own.length < 4 ? [{ label: "For", value: shortPlace(linked.stop.place) }] : [])];
  const openPdf = isPdf && !!fileUrl;
  const otherFile = !!d.file && ((!isImage && !isPdf) || unread) && !!savedUrl;
  const directions = d.category === "Hotels & Stays" && linked?.stop.coords ? mapsPlaceUrl(linked.stop) : null;
  const hint = boost ? "Turn the brightness up. Tap to make it bigger" : isPdf ? "Tap a page to make it bigger" : d.category === "Tickets & Darshan" ? "Tap the ticket to make it bigger" : "Tap the picture to make it bigger";
  // Turned white for a scanner, nothing lies over the code
  const old = !!state && !boost;
  const foot = facts.length > 0 || !!d.details || (isPrivate && !!d.code) || openPdf || otherFile || !!directions;

  const tools: { icon: IconName; label: string; run: () => void; off?: boolean }[] = [
    { icon: "copy", label: "Copy", run: () => void copyWithToast(d.code, isPrivate ? `the ${what}` : d.code), off: !d.code },
    // With no share sheet (a laptop browser) the file is saved, or the details are copied
    { icon: "share", label: shareLabel("Share", d.file ? "Save" : "Copy all"), run: () => void share() },
    ...(onOpenStop ? [{ icon: "pin" as const, label: onPlan ? "On the plan" : "Link to plan", run: () => onOpenStop(d) }] : []),
    ...(onEdit && mine ? [{ icon: "pencil" as const, label: "Edit", run: () => onEdit(d) }] : []),
    ...(mayDelete ? [{ icon: "trash" as const, label: "Delete", run: () => void remove() }] : []),
  ];

  return (
    <Overlay>
      <div ref={box} role="dialog" aria-modal="true" aria-label={`${d.title}, ${kind.name}`} tabIndex={-1} className={cn("vt-v outline-none", boost && "vt-v-on")}>
        <header>
          <h2>{named ? d.title : kind.name}</h2>
          <button type="button" onClick={() => setBoost((b) => !b)} aria-pressed={boost} aria-label="Bright screen, for a scanner" className="vt-bright">
            <Icon name="sun" className="w-5 h-5" strokeWidth={1.9} />
            Bright
          </button>
          <RoundButton label="Close" icon="x" onClick={onClose} />
        </header>
        {boost && !pictured && (
          <p role="status" className="vt-tip">
            Turn the brightness up. The screen stays on.
          </p>
        )}

        <div ref={scroll} className={cn("vt-scroll no-scrollbar", pictured && "vt-scroll-pic")}>
          <article className={cn("vt-paper", old && state === "used" && "vt-old")}>
            <div className={cn("vt-top", !foot && "vt-only")}>
              <div data-look={look.tone} className={cn("vt-band", look.tone === "id" && "vt-light")}>
                <PaperIcon look={look} />
                <div>
                  <h3 ref={name}>{d.title}</h3>
                  {under && <small>{under}</small>}
                </div>
              </div>

              {/* The same line in both, so the code stays where it is when the screen turns white */}
              {pictured && (
                <p role="status" className="vt-hint">
                  {hint}
                </p>
              )}
              {isImage && fileUrl && !unread && (
                <button type="button" onClick={(e) => setBig({ src: fileUrl, alt: d.title, at: spotOf(e, e.currentTarget) })} aria-label={`${d.title}. Tap to make it bigger`} className="vt-shot">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={fileUrl} alt="" draggable={false} onError={seen.tryAgain} onLoad={(e) => place(e.currentTarget)} />
                </button>
              )}
              {pdf.pages.length > 0 && (
                <div className="vt-pages">
                  {pdf.pages.map((src, i) => (
                    <button key={i} type="button" onClick={(e) => setBig({ src, alt: `${d.title}, page ${i + 1}`, at: spotOf(e, e.currentTarget) })} aria-label={`Page ${i + 1} of ${pdf.total}. Tap to make it bigger`} className="vt-shot">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" draggable={false} onLoad={i === 0 ? (e) => place(e.currentTarget) : undefined} />
                    </button>
                  ))}
                  {pdf.total > pdf.pages.length && (
                    <div className="vt-rest">
                      <p>
                        This PDF has {pdf.total} pages. The first {pdf.pages.length} are here.
                      </p>
                      <PaperButton tone="line" disabled={pdf.reading} onClick={pdf.more} className="w-full">
                        {pdf.reading ? "Opening more pages" : `Show ${Math.min(PDF_PAGES, pdf.total - pdf.pages.length)} more`}
                      </PaperButton>
                    </div>
                  )}
                </div>
              )}
              {pdf.reading && !pdf.pages.length && (
                <p role="status" className="vt-say vt-first">
                  Opening the pages
                </p>
              )}

              {/* With a picture the stamp lies across it; with none it has a line of its own, clear of the number */}
              {old && !pictured && <Stamp state={state} line />}
              {unread && (
                <p role="status" className="vt-here">
                  <Icon name="alert" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                  This phone can&apos;t show this kind of picture. Open it in another app, or add a screenshot of it.
                </p>
              )}
              {pdf.trouble && !pictured && (
                <p role="status" className="vt-here">
                  <Icon name="alert" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                  {pdf.trouble === "password" ? "This PDF is locked with a password, so its pages can't be shown here. Open it and type the password." : pdf.trouble === "load" ? "The pages can't be shown just now. Open the PDF instead." : "This PDF is damaged, so its pages can't be shown here. Add it again, or try to open it."}
                </p>
              )}

              {d.code &&
                (pictured ? (
                  <p className="vt-num">
                    {what === "PNR" ? "PNR" : "Number"}
                    <b aria-live="polite">
                      <FitCode code={code} />
                    </b>
                  </p>
                ) : (
                  <p className="vt-code" aria-live="polite">
                    <FitCode code={code} />
                  </p>
                ))}
              {say && <p className={cn("vt-say", !d.code && !pictured && "vt-first")}>{boost && pictured ? `${say}. The screen stays on` : say}</p>}
              {/* Only said once it is known: a traveller at a gate with no signal relies on it */}
              {missing && (
                <p role="status" className="vt-here">
                  <Icon name="alert" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                  The file is not on this phone yet. Connect to the internet to save it.
                </p>
              )}
              {!d.code && !d.file && !d.details && <p className="vt-say vt-first">Nothing is saved on it yet.{mine ? " Edit it to add a file or a number." : ""}</p>}
              {old && pictured && <Stamp state={state} />}
            </div>

            {foot && (
              <div className="vt-foot">
                {facts.length > 0 && <Facts items={facts} />}
                {d.details && <p className="vt-notes">{d.details}</p>}
                {isPrivate && d.code && (
                  <PaperButton tone={shown ? "line" : "gold"} onClick={() => setShown((x) => !x)} className="w-full">
                    {shown ? "Hide number" : "Show number"}
                  </PaperButton>
                )}
                {(openPdf || otherFile) && (
                  <PaperButton tone="line" icon="external" onClick={() => void openFile()} className="w-full">
                    Open {isPdf ? "PDF" : "file"}, {formatBytes(d.file!.bytes)}
                  </PaperButton>
                )}
                {isPdf && onImport && !pdf.trouble && (
                  <PaperButton tone="line" icon="sparkles" onClick={() => onImport(d)} className="w-full">
                    Read it into the plan
                  </PaperButton>
                )}
                {directions && (
                  <a href={directions} target="_blank" rel="noopener noreferrer" className={paperBtn("line", "w-full")}>
                    <Icon name="navigate" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                    Directions
                  </a>
                )}
              </div>
            )}
          </article>
        </div>

        <div className="vt-acts">
          <div className="mx-auto max-w-[400px]">
            {warn && (
              <div role="alertdialog" aria-label="This one is private" className="vt-ask">
                Only you can see this one. Share it anyway?
                <div className="pp-acts">
                  <PaperButton tone="line" autoFocus onClick={() => setWarn(false)}>
                    Cancel
                  </PaperButton>
                  <PaperButton tone="gold" onClick={() => void share(true)}>
                    Share
                  </PaperButton>
                </div>
              </div>
            )}
            {mine ? (
              <button type="button" role="switch" aria-checked={!isPrivate} onClick={() => void setShared(isPrivate)} className="td-sw">
                <span>
                  {forOne ?? "Everyone on the trip"} can see it
                  <small>{isPrivate ? "Only you, for now" : forOne ? `${forMember?.userId ? "" : "Once they join the trip. "}${whoRuns(trip).replace(/^t/, "T")} can too` : others.length ? names(others) : "Nobody else is on the trip yet"}</small>
                </span>
                <i aria-hidden />
              </button>
            ) : (
              <p className="vt-who">
                {forOne ? `Only ${seenBy(trip, d.forMemberId === me.id ? "you" : forOne)} can see it` : "Everyone on the trip can see it"}
                <small>Added by {trip.members.find((m) => m.userId === d.createdBy)?.name ?? "someone who left the trip"}</small>
              </p>
            )}
            <div className="vt-tools">
              {tools.map((t) => (
                <button key={t.icon} type="button" onClick={t.run} disabled={t.off}>
                  <Icon name={t.icon} className="w-5 h-5" strokeWidth={1.9} />
                  {t.label}
                </button>
              ))}
            </div>
            {!mine && (
              <button type="button" onClick={() => setReporting(true)} className="vt-report">
                <Icon name="flag" className="w-4 h-4" />
                Report this document
              </button>
            )}
          </div>
        </div>
        {big && <BigPicture {...big} onClose={() => setBig(null)} />}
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

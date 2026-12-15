"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { fmtMonthDay, fmtTime, parseISODate } from "@/lib/dates";
import { nearestKnownCoords } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { track } from "@/lib/analytics";
import { aiConfigured, aiExtract, type AiError } from "@/lib/import/ai";
import { openUnlock } from "@/lib/paywall";
import { FREE_AI_IMPORTS_PER_TRIP, tripHasPro } from "@/lib/plans";
import { applyImport, planEndDate, planImport, targetLabel } from "@/lib/import/apply";
import { draftStats, MODE_META, TRANSPORT_MODES, type DraftStop, type ImportDraft } from "@/lib/import/draft";
import { parseItineraryText } from "@/lib/import/parse";
import { MAX_IMAGES, MAX_IMAGES_TOTAL_B64 } from "@/lib/import/gemini";
import { imageToJpeg, needsPageImages, readPdfText, renderPdfPages } from "@/lib/import/pdf";
import { matchPins } from "@/lib/import/pins";
import { formatBytes } from "@/lib/money";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import type { LatLng, TripDoc } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Checkbox } from "../ui/Toggle";
import { Overlay, Sheet, useEscape } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { primaryBtn } from "../ui/form";
import { ReportSheet } from "../safety/ReportSheet";
import { useTripData } from "./TripContext";

/**
 * Import Itinerary: a travel-agent PDF, a screenshot or a pasted WhatsApp plan →
 * Gemini (via the server) or the offline reader → review every stop → into the trip.
 */

type Source = { kind: "pdf"; file: Blob; name: string; doc?: TripDoc } | { kind: "image"; file: Blob; name: string } | { kind: "text"; text: string };
type Reader = "ai" | "offline";
type PinState = "looking" | "found" | "none" | "offline";

interface ReviewStop extends DraftStop {
  key: string;
  /** index into draft.days */
  dayIdx: number;
  included: boolean;
  coords: LatLng | null;
  pin: PinState;
}

const MAX_FILE = 25 * 1024 * 1024;

const SAMPLE = `Day 1 (Dec 18):
07:15 AM - IndiGo 6E-412 flight Pune to Varanasi
02:00 PM - Check-in Assi Ghat Heritage Stay - Pre-booked airport cab
05:45 PM - Dashashwamedh Ghat Ganga Aarti

Day 2 (Dec 19):
05:30 AM - Sunrise Private Boat Ride (Assi to Manikarnika)
08:30 AM - Kashi Vishwanath Sugam Darshan - Gate 4, no phones
Evening: Kashi Chaat Bhandar`;

const STEPS = ["Reading pages and text", "Finding days, stops and timings", "Matching transport legs and map pins"];

export function ImportFlow({ onClose, fromDoc }: { onClose: () => void; fromDoc?: TripDoc }) {
  const { trip, user } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const online = useOnline();
  const ai = aiConfigured() && online;
  const [step, setStep] = useState<"pick" | "reading" | "review">(fromDoc ? "reading" : "pick");
  const [tab, setTab] = useState<"pdf" | "text">("pdf");
  /** The server said this free trip's AI imports are used up */
  const [locked, setLocked] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<{ message: string; saveable?: Source } | null>(null);
  const [progress, setProgress] = useState(0);
  /** What the reading step is doing right now, and for how long (long plans take a while) */
  const [detail, setDetail] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [source, setSource] = useState<Source | null>(null);
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [reader, setReader] = useState<Reader>("offline");
  const [stops, setStops] = useState<ReviewStop[]>([]);
  const [moveStart, setMoveStart] = useState(true);
  const [saveVault, setSaveVault] = useState(true);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const run = useRef<AbortController | null>(null);

  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => {
    if (step !== "reading") return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [step]);

  // Vault → "Import to Plan"
  const started = useRef(false);
  useEffect(() => {
    if (!fromDoc || started.current) return;
    started.current = true;
    void (async () => {
      const blob = fromDoc.file ? await repo().getBlob(fromDoc.file.blobKey) : undefined;
      if (!blob) {
        setError({ message: "This document's file isn't on this device" });
        setStep("pick");
        return;
      }
      void start({ kind: "pdf", file: blob, name: fromDoc.file?.name ?? fromDoc.title, doc: fromDoc });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDoc]);

  async function start(src: Source) {
    run.current?.abort();
    const ctrl = new AbortController();
    run.current = ctrl;
    setSource(src);
    setError(null);
    setProgress(0);
    setDetail("");
    setStep("reading");
    const useAi = aiConfigured() && navigator.onLine;
    try {
      let pdfText = "";
      let images: string[] = [];
      let scanned = false;
      if (src.kind === "pdf") {
        const r = await readPdfText(src.file);
        pdfText = r.text;
        scanned = !r.hasText;
        // Scanned pages, or an Indian-script PDF whose text layer can't be trusted for spelling
        const indic = !scanned && needsPageImages(pdfText);
        if ((scanned || indic) && useAi) images = await renderPdfPages(src.file, indic ? MAX_IMAGES : 6, indic ? 1000 : 1100, MAX_IMAGES_TOTAL_B64, (n, of) => setDetail(`Preparing page ${n} of ${of}`));
        setDetail(images.length > 4 ? "Long plans can take up to 2 minutes" : "");
      } else if (src.kind === "image") {
        scanned = true;
        if (useAi) images = [await imageToJpeg(src.file)];
      } else pdfText = src.text;
      if (ctrl.signal.aborted) return;
      setProgress(1);

      let result: ImportDraft | null = null;
      let by: Reader = "offline";
      let aiProblem = "";
      let proBlocked = false;
      if (useAi && (pdfText || images.length)) {
        try {
          result = await aiExtract(images.length ? { images, text: pdfText || undefined } : { text: pdfText }, { startDate: trip.startDate, tripName: trip.name, tripId: trip.id }, ctrl.signal);
          by = "ai";
          track("ai_import_used", { plan: trip.plan ?? "none" });
        } catch (e) {
          if (ctrl.signal.aborted) return;
          aiProblem = (e as Error).message;
          if ((e as AiError).code === "pro") {
            proBlocked = true;
            track("pro_feature_blocked", { feature: "ai_import" });
          }
        }
      }
      const hasStops = (d: ImportDraft | null) => !!d?.days.some((x) => x.stops.length);
      if (!hasStops(result) && pdfText) {
        const local = parseItineraryText(pdfText, trip.startDate);
        if (hasStops(local)) {
          result = local;
          by = "offline";
        }
      }
      if (ctrl.signal.aborted) return;
      if (!result || !hasStops(result)) {
        const what = src.kind === "text" ? "this text" : src.kind === "image" ? "this screenshot" : "this PDF";
        let message: string;
        if (scanned && !useAi) message = navigator.onLine ? `${src.kind === "image" ? "Screenshots" : "Scanned PDFs"} need AI reading, which isn't connected yet.` : `${src.kind === "image" ? "Screenshots" : "Scanned PDFs"} need internet to read.`;
        else if (!navigator.onLine) message = `Couldn't find days and times in ${what} offline. AI reading needs internet.`;
        else message = aiProblem || `Couldn't find days and times in ${what}. Try pasting the plan as text, one stop per line like “07:15 AM - Flight to Varanasi”.`;
        setError({ message, saveable: src.kind === "pdf" && !src.doc ? src : undefined });
        setStep("pick");
        if (proBlocked) {
          setLocked(true);
          openUnlock(trip.id, "ai_import");
        }
        return;
      }
      if (aiProblem && by === "offline") toast(`${aiProblem} · used the offline reader`, proBlocked ? { label: "Unlock", run: () => openUnlock(trip.id, "ai_import") } : undefined);
      setProgress(2);

      const review: ReviewStop[] = result.days.flatMap((d, dayIdx) => d.stops.map((s) => ({ ...s, key: newId(), dayIdx, included: true, coords: null, pin: (navigator.onLine ? "looking" : "offline") as PinState })));
      setDraft(result);
      setReader(by);
      setStops(review);
      setMoveStart(true);
      setSaveVault(src.kind === "pdf" && !src.doc);
      setProgress(3);
      await new Promise((r) => setTimeout(r, 250));
      if (ctrl.signal.aborted) return;
      setStep("review");

      if (navigator.onLine) {
        const cap = setTimeout(() => ctrl.abort(), 20_000);
        await matchPins(
          review.map((s) => ({ key: s.key, query: s.mapQuery, place: s.placeEn || s.place })),
          nearestKnownCoords(trip.days, trip.days.length),
          (key, coords) => setStops((prev) => prev.map((s) => (s.key === key ? { ...s, coords, pin: coords ? "found" : "none" } : s))),
          ctrl.signal,
        );
        clearTimeout(cap);
        setStops((prev) => prev.map((s) => (s.pin === "looking" ? { ...s, pin: "none" } : s)));
      }
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError({ message: (e as Error).message || "Couldn't read that file" });
      setStep("pick");
    }
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE) return setError({ message: `That file is ${formatBytes(file.size)} — the limit is 25 MB` });
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isPdf) void start({ kind: "pdf", file, name: file.name });
    else if (file.type.startsWith("image/")) void start({ kind: "image", file, name: file.name || "Screenshot" });
    else if (file.type.startsWith("text/") || /\.txt$/i.test(file.name)) void file.text().then((t) => start({ kind: "text", text: t }));
    else setError({ message: "Pick a PDF, a screenshot or a .txt file" });
  }

  async function saveToVault(src: Extract<Source, { kind: "pdf" }>, details: string): Promise<void> {
    const id = newId();
    const blobKey = `doc-${trip.id}-${id}-${Date.now().toString(36)}`;
    await repo().putBlob(blobKey, src.file);
    await repo().add(trip.id, "docs", {
      id,
      tripId: trip.id,
      title: src.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 60) || "Itinerary",
      category: "Itinerary & Plans",
      stopId: null,
      day: null,
      code: "",
      details,
      file: { blobKey, name: src.name, mime: "application/pdf", bytes: src.file.size },
      visibility: "shared",
      createdAt: Date.now(),
      createdBy: user.id,
    });
  }

  function cancelReading() {
    run.current?.abort();
    if (fromDoc) onClose();
    else setStep("pick");
  }

  if (step === "review" && draft) {
    return (
      <ReviewScreen
        draft={draft}
        reader={reader}
        stops={stops}
        setStops={setStops}
        moveStart={moveStart}
        setMoveStart={setMoveStart}
        saveVault={source?.kind === "pdf" && !source.doc ? saveVault : null}
        setSaveVault={setSaveVault}
        busy={busy}
        onBack={() => {
          run.current?.abort();
          if (fromDoc) onClose();
          else setStep("pick");
        }}
        onImport={async () => {
          setBusy(true);
          try {
            const plan = planImport(trip, draft, moveStart);
            const picked = stops
              .filter((s) => s.included && s.place.trim())
              .map((s) => ({ day: plan.targets[s.dayIdx], time: s.time, place: s.place, note: s.note, placeEn: s.placeEn, noteEn: s.noteEn, mode: s.mode, estimated: s.estimated, coords: s.coords }));
            const r = applyImport(trip, draft, plan, picked);
            await repo().updateTrip(trip.id, {
              days: r.days,
              ...(r.startDate !== trip.startDate ? { startDate: r.startDate } : {}),
              ...(draft.language && !trip.planLanguage ? { planLanguage: draft.language } : {}),
            });
            if (saveVault && source?.kind === "pdf" && !source.doc) await saveToVault(source, `Imported ${r.added} stop${r.added === 1 ? "" : "s"} into the itinerary`);
            run.current?.abort();
            const day = r.firstDay ?? 1;
            setUI({ day });
            switchTab(trip.id, "itinerary");
            toast(r.added ? `${r.added} stop${r.added === 1 ? "" : "s"} imported to ${trip.name}${r.skipped ? ` · ${r.skipped} already there` : ""}` : `Nothing new — ${r.skipped} stop${r.skipped === 1 ? " was" : "s were"} already on the schedule`);
            onClose();
          } catch (e) {
            toastError(`Couldn't import: ${(e as Error).message}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    );
  }

  const freeTrip = !tripHasPro(trip);
  const sourceName = source?.kind === "text" ? "Pasted plan" : (source?.name ?? fromDoc?.title ?? "");
  const sourceTag = source?.kind === "text" ? "TXT" : source?.kind === "image" ? "IMG" : "PDF";
  const pickFile = (accept: string) => {
    const el = fileInput.current;
    if (!el) return;
    el.accept = accept;
    el.click();
  };

  return (
    <Sheet
      open
      onClose={step === "reading" ? cancelReading : onClose}
      title={
        <span className="flex items-center gap-2">
          {step === "reading" ? "Reading your plan" : tab === "text" ? "Paste your plan" : "Import a plan"}
          <span className={cn("px-2 py-0.5 rounded-full border t-label font-semibold", ai ? "bg-orbit-50 border-orbit-200/80 text-orbit-700" : "bg-well border-line text-muted")}>{ai ? "AI" : "Offline reader"}</span>
        </span>
      }
    >
      {step === "reading" ? (
        <div className="pb-4 space-y-4 animate-fade-up [animation-duration:0.2s]">
          <div className="relative overflow-hidden rounded-3xl bg-card border border-line shadow-lift p-4">
            <div className="flex items-center gap-3.5">
              <DocArt tag={sourceTag} />
              <div className="min-w-0">
                <p className="t-body font-semibold text-ink truncate">{sourceName}</p>
                <p className="t-label text-muted">{ai ? "Reading with Orbit AI" : "Reading with the offline reader"}</p>
              </div>
            </div>
            <div className="mt-4 space-y-2.5" aria-hidden>
              {[70, 100, 85, 55, 100, 65].map((w, i) => (
                <div key={i} className="shimmer h-2.5 rounded-full" style={{ width: `${w}%`, animationDelay: `${i * 90}ms` }} />
              ))}
            </div>
          </div>
          <p className="text-center t-label font-semibold text-muted min-h-4" aria-live="polite">
            {[detail, elapsed >= 5 ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}` : ""].filter(Boolean).join(" · ")}
          </p>
          <ol className="rounded-3xl bg-well p-4 space-y-3" aria-label="Progress">
            {STEPS.map((label, i) => {
              const done = progress > i;
              const active = progress === i;
              return (
                <li key={label} className={cn("flex items-center gap-3 t-label font-semibold transition-colors", done || active ? "text-ink" : "text-muted")}>
                  <span className={cn("w-6 h-6 rounded-full flex items-center justify-center t-label shrink-0", done ? "bg-orbit-600 text-white" : active ? "border-2 border-orbit-500 border-t-transparent animate-spin" : "border-2 border-line")}>
                    {done ? (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
                        <path pathLength={1} d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.4s" }} />
                      </svg>
                    ) : active ? (
                      ""
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span>
                    {i === 1 && ai ? "Reading days, stops & timings with AI" : label}
                    {done && <span className="sr-only"> — done</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={cancelReading} className="w-full min-h-11 t-label font-semibold text-muted hover:text-ink">
            Cancel
          </button>
        </div>
      ) : (
        <div className="pb-4 space-y-4">
          {!online ? (
            <div className="rounded-2xl bg-gold-50 border border-gold-200 p-3 flex items-start gap-2.5">
              <Icon name="wifiOff" className="w-4 h-4 shrink-0 mt-px text-gold-800" strokeWidth={2} />
              <p className="t-label font-semibold text-gold-800">You&apos;re offline. Day-wise plans with times still work; scanned PDFs and free-form brochures need internet for AI reading.</p>
            </div>
          ) : !ai ? (
            <p className="t-label font-semibold text-muted bg-well border border-line rounded-xl px-3 py-2">AI reading isn&apos;t connected on this build — the offline reader handles day-wise plans with times.</p>
          ) : null}

          {locked && (
            <div className="rounded-3xl bg-card border border-line shadow-lift p-5 text-center animate-pop">
              <span className="mx-auto mb-2.5 w-14 h-14 rounded-[18px] bg-gold-50 text-gold-800 flex items-center justify-center" aria-hidden>
                <Icon name="lock" className="w-6 h-6" strokeWidth={2.2} />
              </span>
              <h3 className="t-title text-ink">You&apos;ve used the free AI imports</h3>
              <p className="mt-1 t-label text-muted">
                Each free trip gets {FREE_AI_IMPORTS_PER_TRIP} AI imports. Orbit Pro or a Trip Pass removes the limit. Day-wise plans with times still work with the offline reader.
              </p>
              <button type="button" onClick={() => openUnlock(trip.id, "ai_import")} className="mt-3.5 w-full min-h-[52px] rounded-2xl bg-gold-400 hover:bg-gold-500 text-ongold t-body font-bold press">
                See Orbit Pro
              </button>
            </div>
          )}

          <input ref={fileInput} type="file" accept="application/pdf,.pdf,image/*,text/plain,.txt" className="hidden" onChange={onFile} aria-label="Itinerary file" />

          {tab === "pdf" ? (
            <div className="space-y-3">
              <p className="t-body text-muted">{ai ? "Orbit's AI reads a booking PDF, a screenshot or a plan you paste, and builds the days for you." : "The offline reader finds days and times in a PDF or a plan you paste."}</p>
              <button
                type="button"
                onClick={() => pickFile(ai ? "application/pdf,.pdf,text/plain,.txt" : "application/pdf,.pdf,image/*,text/plain,.txt")}
                className="group w-full rounded-3xl border-2 border-dashed border-line hover:border-orbit-400 bg-card px-4 pt-5 pb-4 flex flex-col items-center text-center transition-colors press"
              >
                <DocStack />
                <span className="block t-title text-ink">{ai ? "Choose a PDF" : "Choose an itinerary PDF"}</span>
                <span className="block t-label text-muted">{ai ? "A travel agent's plan, a hotel, flight or tour booking" : "Agent brochures, MakeMyTrip PDFs"}</span>
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => pickFile("image/*")} className="min-h-[96px] rounded-3xl bg-card border border-line shadow-lift p-3.5 flex flex-col items-start gap-2 text-left press">
                  <span className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center" aria-hidden>
                    <Icon name="image" className="w-5 h-5" strokeWidth={2} />
                  </span>
                  <span>
                    <span className="block t-body font-semibold text-ink">Screenshot</span>
                    <span className="block t-label text-muted">{ai ? "WhatsApp or a booking" : online ? "Needs AI reading" : "Needs internet"}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab("text");
                    setError(null);
                  }}
                  className="min-h-[96px] rounded-3xl bg-card border border-line shadow-lift p-3.5 flex flex-col items-start gap-2 text-left press"
                >
                  <span className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center" aria-hidden>
                    <Icon name="copy" className="w-5 h-5" strokeWidth={2} />
                  </span>
                  <span>
                    <span className="block t-body font-semibold text-ink">Paste text</span>
                    <span className="block t-label text-muted">From notes, mail or a chat</span>
                  </span>
                </button>
              </div>
              {freeTrip && ai && !locked && (
                <p className="flex items-center justify-center gap-2 t-label font-semibold text-muted">
                  <span className="w-2 h-2 rounded-full bg-gold-400" aria-hidden />
                  Free trips get {FREE_AI_IMPORTS_PER_TRIP} AI imports
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setTab("pdf");
                  setError(null);
                }}
                className="min-h-11 -ml-1 px-1 t-label font-semibold text-muted hover:text-ink inline-flex items-center gap-1"
              >
                <Icon name="chevronLeft" className="w-3.5 h-3.5" /> Other ways to import
              </button>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={8}
                aria-label="Itinerary text"
                placeholder={"Paste a WhatsApp plan, e.g.\nDay 1 (Dec 18):\n07:15 AM - Flight Pune to Varanasi\n05:45 PM - Ganga Aarti"}
                className="w-full p-3.5 rounded-3xl bg-well border border-control text-base font-medium text-ink leading-relaxed focus:outline-none focus:border-orbit-500 resize-none"
              />
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => setText(SAMPLE)} className="min-h-11 t-label font-semibold text-orbit-600 hover:underline">
                  Use a sample plan
                </button>
                <span className="t-label font-semibold text-muted tabular-nums">{text.length ? `${text.length.toLocaleString("en-IN")} chars` : ""}</span>
              </div>
              <button type="button" disabled={!text.trim()} onClick={() => void start({ kind: "text", text })} className={primaryBtn}>
                Read my plan
              </button>
            </div>
          )}

          {error && !locked && (
            <div role="alert" className="rounded-2xl bg-danger-tint border border-danger-line p-3 space-y-2.5">
              <p className="t-label font-semibold text-danger">{error.message}</p>
              {error.saveable && error.saveable.kind === "pdf" && (
                <button
                  type="button"
                  onClick={async () => {
                    await saveToVault(error.saveable as Extract<Source, { kind: "pdf" }>, "Saved to import later — open it here and tap Import to Plan");
                    toast("PDF saved to the Vault · import it from there when you're online");
                    onClose();
                  }}
                  className={buttonCls({ variant: "primary", size: "md", full: true })}
                >
                  Save PDF to Vault for later
                </button>
              )}
            </div>
          )}
          {error && locked && error.saveable && error.saveable.kind === "pdf" && (
            <button
              type="button"
              onClick={async () => {
                await saveToVault(error.saveable as Extract<Source, { kind: "pdf" }>, "Saved to import later — open it here and tap Import to Plan");
                toast("PDF saved to the Vault");
                onClose();
              }}
              className={buttonCls({ variant: "secondary", size: "md", full: true })}
            >
              Save PDF to Vault for later
            </button>
          )}

          <p className="t-label text-muted text-center px-2">Days, timings, transport &amp; map pins are filled in for you — you check every stop before anything is added.</p>
        </div>
      )}
    </Sheet>
  );
}

/** Three pages fanned out, the front one a PDF: the picker's big tile */
function DocStack() {
  const page = (cls: string, tag?: boolean) => (
    <span className={cn("absolute left-1/2 top-1.5 -ml-[34px] w-[68px] h-[86px] rounded-[10px] bg-card border border-line shadow-lift px-2 py-2.5 flex flex-col gap-[5px] transition-transform duration-500 [transition-timing-function:var(--ease-spring)]", cls)}>
      <i className="block h-1 w-3/5 rounded-full bg-orbit-200" />
      <i className="block h-1 rounded-full bg-line" />
      <i className="block h-1 rounded-full bg-line" />
      <i className="block h-1 w-4/5 rounded-full bg-line" />
      {tag && <span className="absolute bottom-2 left-2 px-1 rounded bg-danger-solid text-white t-label font-bold">PDF</span>}
    </span>
  );
  return (
    <span className="relative block h-24 w-[150px] mb-2" aria-hidden>
      {page("-rotate-[8deg] -translate-x-[30px] group-hover:-rotate-[14deg] group-hover:-translate-x-[44px]")}
      {page("rotate-[8deg] translate-x-[30px] group-hover:rotate-[14deg] group-hover:translate-x-[44px]")}
      {page("group-hover:-translate-y-2", true)}
    </span>
  );
}

/** A tilted page with a type tag, for the reading card */
function DocArt({ tag }: { tag: string }) {
  return (
    <span className="relative w-14 h-16 shrink-0" aria-hidden>
      <span className="absolute inset-0 rounded-[10px] bg-well border border-line -rotate-[10deg]" />
      <span className="absolute inset-0 rounded-[10px] bg-card border border-line shadow-lift rotate-[6deg] px-2 py-2 flex flex-col gap-1">
        <i className="block h-1 w-3/5 rounded-full bg-orbit-200" />
        <i className="block h-1 rounded-full bg-line" />
        <i className="block h-1 w-4/5 rounded-full bg-line" />
        <span className="mt-auto self-start px-1 rounded bg-danger-tint text-danger t-label font-bold">{tag}</span>
      </span>
    </span>
  );
}

function ReviewScreen({
  draft,
  reader,
  stops,
  setStops,
  moveStart,
  setMoveStart,
  saveVault,
  setSaveVault,
  busy,
  onBack,
  onImport,
}: {
  draft: ImportDraft;
  reader: Reader;
  stops: ReviewStop[];
  setStops: (fn: (prev: ReviewStop[]) => ReviewStop[]) => void;
  moveStart: boolean;
  setMoveStart: (v: boolean) => void;
  /** null: the source isn't a new PDF */
  saveVault: boolean | null;
  setSaveVault: (v: boolean) => void;
  busy: boolean;
  onBack: () => void;
  onImport: () => void;
}) {
  const { trip } = useTripData();
  const [editing, setEditing] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  useEscape(!reporting, () => (editing ? setEditing(null) : onBack()));
  const plan = useMemo(() => planImport(trip, draft, moveStart), [trip, draft, moveStart]);
  const included = stops.filter((s) => s.included);
  const stats = draftStats({ title: "", days: [{ day: 1, date: null, title: "", stay: "", stops: included }] });
  const update = (key: string, patch: Partial<ReviewStop>) => setStops((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const lo = Math.min(...plan.targets);
  const hi = Math.max(...plan.targets);
  const fmt = (iso: string) => fmtMonthDay(parseISODate(iso));
  const looking = stops.some((s) => s.pin === "looking");

  return (
    <Overlay>
      <div className="absolute inset-0 z-[65] bg-well flex flex-col animate-fade-up [animation-duration:0.18s]" role="dialog" aria-modal="true" aria-label="Review the imported plan">
        <header className="bg-card border-b border-line px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 shrink-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={onBack} className="t-label font-semibold text-muted hover:text-ink flex items-center gap-1">
              <Icon name="chevronLeft" className="w-3.5 h-3.5" /> Back
            </button>
            <h2 className="t-title text-ink">Check what I found</h2>
            <span className={cn("px-2 py-0.5 rounded-full t-label font-semibold", reader === "ai" ? "bg-orbit-50 text-orbit-700" : "bg-well text-muted")}>{reader === "ai" ? "AI" : "Offline"}</span>
          </div>
          {reader === "ai" && (
            <p className="t-label text-muted">
              AI read this plan and can get details wrong. Check each stop.{" "}
              <button type="button" onClick={() => setReporting(true)} className="font-semibold text-orbit-700 underline underline-offset-2">
                Report a problem
              </button>
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <p className="t-label font-semibold text-ink tabular-nums">
              {draft.days.length} day{draft.days.length === 1 ? "" : "s"} · {stats.stops} stop{stats.stops === 1 ? "" : "s"} · {stats.legs} transport leg{stats.legs === 1 ? "" : "s"}
            </p>
            {stats.estimated > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-gold-50 text-gold-800 border border-gold-200 t-label font-semibold">
                {stats.estimated} timing{stats.estimated === 1 ? "" : "s"} estimated — tap to edit
              </span>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto no-scrollbar px-3.5 py-3 space-y-4">
          <div className="rounded-2xl bg-card border border-line p-3 space-y-2 t-label">
            <p className="font-semibold text-ink">
              Into <span className="text-orbit-700">{trip.name}</span> · {lo === hi ? `Day ${lo}` : `Days ${lo}–${hi}`}
              {plan.by === "dates" ? " by date" : ""}
            </p>
            {plan.canMoveStart && plan.draftStart && (
              <label className="flex items-start gap-2.5 cursor-pointer">
                <Checkbox checked={moveStart} onChange={setMoveStart} />
                <span className="text-muted font-medium leading-snug">
                  Use the PDF&apos;s dates — the trip moves to <b className="text-ink">{fmt(plan.draftStart)}</b>
                  {moveStart ? ` – ${fmt(planEndDate(trip, plan))}` : ""}
                </span>
              </label>
            )}
            {plan.mismatch && !plan.canMoveStart && plan.draftStart && <p className="text-gold-800 font-semibold leading-snug">The PDF starts {fmt(plan.draftStart)}, outside this trip&apos;s dates — days are matched by number instead.</p>}
            {plan.extraDays > 0 && (
              <p className="text-muted font-medium">
                <Icon name="plus" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                Adds {plan.extraDays} day{plan.extraDays === 1 ? "" : "s"} — the trip will end {fmt(planEndDate(trip, plan))}
              </p>
            )}
            {looking && (
              <p className="text-muted font-semibold inline-flex items-center gap-1.5">
                <Icon name="pin" className="w-3.5 h-3.5" />
                Finding map pins…
              </p>
            )}
          </div>

          {/* Rows arrive one after another, in order across the days */}
          {draft.days.map((d, dayIdx) => {
            const dayStops = stops.filter((s) => s.dayIdx === dayIdx);
            const before = stops.filter((s) => s.dayIdx < dayIdx).length;
            return (
              <section key={dayIdx} className="space-y-2" aria-label={`Day ${plan.targets[dayIdx]}`}>
                <div className="sticky top-0 z-10 py-1 bg-warmbg flex items-center gap-2 min-w-0">
                  <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-orbit-50 border border-orbit-100 text-orbit-700 t-label font-semibold">{targetLabel(trip, plan, plan.targets[dayIdx])}</span>
                  {d.title && <span className="t-label font-semibold text-muted truncate">{d.title}</span>}
                </div>
                {d.stay && (
                  <p className="t-label font-semibold text-success px-1 inline-flex items-center gap-1.5">
                    <Icon name="bed" className="w-3.5 h-3.5" />
                    Stay: {d.stay}
                  </p>
                )}
                <div className="stagger space-y-2">
                  {dayStops.map((s, i) => (
                    <div key={s.key} style={{ "--i": Math.min(before + i, 14) } as CSSProperties}>
                      <ReviewCard s={s} editing={editing === s.key} onEdit={(on) => setEditing(on ? s.key : null)} update={(p) => update(s.key, p)} />
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <div className="bg-card border-t border-line px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shrink-0 space-y-3 shadow-[0_-6px_20px_-8px_rgba(15,23,42,0.08)]">
          {saveVault !== null && (
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="min-w-0">
                <span className="block t-label font-semibold text-ink truncate">Save the original PDF to the Vault</span>
                <span className="block t-label text-muted">Shared with everyone on the trip · saved offline</span>
              </span>
              <Checkbox checked={saveVault} onChange={setSaveVault} label="Save original PDF to Document Vault" />
            </label>
          )}
          <button type="button" onClick={onImport} disabled={busy || !included.length} className={primaryBtn}>
            {busy ? "Importing…" : `Import ${included.length} stop${included.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
      {reporting && (
        <ReportSheet
          target={{ kind: "ai-import", tripId: trip.id, targetId: "", targetUserId: null, summary: `${draft.title || trip.name}: ${draft.days.length} days, ${stats.stops} stops${draft.language ? `, ${draft.language}` : ""}`, title: "Report a problem with this plan" }}
          onClose={() => setReporting(false)}
        />
      )}
    </Overlay>
  );
}

function ReviewCard({ s, editing, onEdit, update }: { s: ReviewStop; editing: boolean; onEdit: (on: boolean) => void; update: (p: Partial<ReviewStop>) => void }) {
  const mode = MODE_META[s.mode];
  const isLeg = s.mode !== "stop";
  const cycle = () => update({ mode: TRANSPORT_MODES[(TRANSPORT_MODES.indexOf(s.mode) + 1) % TRANSPORT_MODES.length] });
  return (
    <article className={cn("bg-card rounded-3xl border p-3.5 transition-opacity duration-300", s.included ? "border-line shadow-lift" : "border-line/50 opacity-50")}>
      <div className="flex items-start gap-2.5">
        <Checkbox checked={s.included} onChange={(on) => update({ included: on })} label={`Include ${s.place}`} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            {editing ? (
              <span className="flex items-center gap-1">
                <input
                  type="time"
                  autoFocus
                  value={s.time}
                  aria-label={`Time for ${s.place}`}
                  onChange={(e) => e.target.value && update({ time: e.target.value, estimated: false })}
                  onKeyDown={(e) => e.key === "Enter" && onEdit(false)}
                  className="px-2 py-0.5 rounded-lg bg-orbit-50 border border-orbit-400 text-base font-semibold text-orbit-800 focus:outline-none"
                />
                <button type="button" onClick={() => onEdit(false)} className="px-2 py-0.5 rounded-lg bg-orbit-600 text-white t-label font-semibold">
                  OK
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onEdit(true)}
                aria-label={`${fmtTime(s.time)}${s.estimated ? ", estimated" : ""} — change time`}
                className={cn("px-2 py-0.5 rounded-lg t-label font-semibold tabular-nums transition", s.estimated ? "bg-gold-50 text-gold-800 border border-gold-200" : "bg-well text-ink hover:bg-orbit-50 hover:text-orbit-700")}
              >
                {fmtTime(s.time)}
              </button>
            )}
            <span className={cn("t-label font-semibold shrink-0", s.estimated ? "text-gold-800" : s.pin === "found" ? "text-success" : "text-muted")}>
              {s.estimated ? "Est. time" : s.pin === "found" ? "Pin matched" : s.pin === "looking" ? "Finding pin…" : s.pin === "offline" ? "Pin when online" : "No pin"}
            </span>
          </div>
          <input
            value={s.place}
            onChange={(e) => update({ place: e.target.value, placeEn: undefined, noteEn: undefined })}
            maxLength={80}
            aria-label="Stop name"
            className={cn("w-full text-base font-semibold text-ink bg-transparent border-b border-transparent focus:border-orbit-300 focus:outline-none pb-0.5", !s.included && "line-through decoration-muted decoration-2")}
          />
          <input
            value={s.note}
            onChange={(e) => update({ note: e.target.value, noteEn: undefined })}
            maxLength={140}
            placeholder="Add a note"
            aria-label={`Note for ${s.place}`}
            className="w-full text-base font-medium text-muted placeholder:text-placeholder bg-transparent border-b border-transparent focus:border-orbit-300 focus:outline-none"
          />
          <div className="pt-0.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={cycle}
              aria-label={`Transport: ${mode.label} — tap to change`}
              className={cn("min-h-10 px-3 rounded-xl border t-label font-semibold flex items-center gap-1.5 transition active:scale-95", isLeg ? "bg-orbit-50 text-orbit-700 border-orbit-200" : "bg-well text-muted border-line")}
            >
              <span aria-hidden>{mode.icon}</span>
              {mode.label}
              <Icon name="rotate" className="w-3.5 h-3.5 opacity-60" />
            </button>
            {s.estimated && s.pin === "found" && <span className="t-label font-semibold text-success">Pin matched</span>}
          </div>
        </div>
      </div>
    </article>
  );
}

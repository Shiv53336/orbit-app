"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { fmtMonthDay, fmtTime, parseISODate, tripEndISO } from "@/lib/dates";
import { haversineKm, nearestKnownCoords, ROAD_FACTOR } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { track } from "@/lib/analytics";
import { aiConfigured, aiExtract, type AiError } from "@/lib/import/ai";
import { openUnlock } from "@/lib/paywall";
import { FREE_AI_IMPORTS_PER_TRIP, tripHasPro } from "@/lib/plans";
import { applyImport, planEndDate, planImport, targetLabel } from "@/lib/import/apply";
import { draftStats, LIMITS, MODE_META, nameForPlan, TRANSPORT_MODES, type DraftStop, type ImportDraft } from "@/lib/import/draft";
import { parseItineraryText } from "@/lib/import/parse";
import { MAX_IMAGES, MAX_IMAGES_TOTAL_B64 } from "@/lib/import/gemini";
import { imageToJpeg, needsPageImages, readPdfText, renderPdfPages } from "@/lib/import/pdf";
import { matchPins } from "@/lib/import/pins";
import { formatBytes } from "@/lib/money";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import type { LatLng, TripDoc } from "@/lib/types";
import { getTripUI, useTripUI } from "@/lib/ui-state";
import type { SharedIn } from "@/lib/shareIn";
import { getDistanceUnit, inUnit, unitWord } from "@/lib/units";
import { Icon } from "../ui/Icon";
import { buttonCls, IconButton } from "../ui/Button";
import { Checkbox } from "../ui/Toggle";
import { Overlay, Sheet, useEscape } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { ReportSheet } from "../safety/ReportSheet";
import { useTripData } from "./TripContext";

/**
 * Import Itinerary: a travel-agent PDF, a screenshot or a pasted WhatsApp plan →
 * Gemini (via the server) or the offline reader → review every stop → into the trip.
 */

type Source = { kind: "pdf"; file: Blob; name: string; doc?: TripDoc } | { kind: "image"; file: Blob; name: string } | { kind: "text"; text: string };
/** How long the pin search may run: about 2.5 s a stop (three are looked up at a time), from 20 s up to 2 minutes. */
export function pinSearchMs(stops: number): number {
  return Math.min(120_000, Math.max(20_000, stops * 2500));
}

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

export function ImportFlow({ onClose, fromDoc, shared }: { onClose: () => void; fromDoc?: TripDoc; /** Shared to Orbit from another app */ shared?: SharedIn }) {
  const { trip, user } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const online = useOnline();
  const ai = aiConfigured() && online;
  const [step, setStep] = useState<"pick" | "reading" | "review">(fromDoc || shared ? "reading" : "pick");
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
        const local = parseItineraryText(pdfText, trip.startDate, { end: tripEndISO(trip) });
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
        // Long enough for the plan's size: 20 seconds cut a 40-stop plan off with most of its pins still to find
        const cap = setTimeout(() => ctrl.abort(), pinSearchMs(review.length));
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

  // Shared from another app: read it straight away
  useEffect(() => {
    if (!shared || started.current) return;
    started.current = true;
    if (shared.text) void start({ kind: "text", text: shared.text });
    else if (shared.file) takeFile(shared.file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) takeFile(file);
  }

  function takeFile(file: File) {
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
              .map((s) => ({ day: plan.targets[s.dayIdx], time: s.time, place: s.place, note: s.note, placeEn: s.placeEn, noteEn: s.noteEn, mode: s.mode, estimated: s.estimated, noTime: s.noTime, coords: s.coords, mapQuery: s.mapQuery }));
            const r = applyImport(trip, draft, plan, picked);
            const name = getTripUI(trip.id).nameFromPlan ? nameForPlan(draft, r.startDate) : trip.name;
            await repo().updateTrip(trip.id, {
              days: r.days,
              ...(name !== trip.name ? { name } : {}),
              ...(r.startDate !== trip.startDate ? { startDate: r.startDate } : {}),
              ...(draft.language && !trip.planLanguage ? { planLanguage: draft.language } : {}),
            }, trip);
            setUI({ nameFromPlan: false });
            if (saveVault && source?.kind === "pdf" && !source.doc) await saveToVault(source, `Imported ${r.added} stop${r.added === 1 ? "" : "s"} into the itinerary`);
            run.current?.abort();
            const day = r.firstDay ?? 1;
            setUI({ day });
            switchTab(trip.id, "itinerary");
            toast(r.added ? `${r.added} stop${r.added === 1 ? "" : "s"} imported to ${name}${r.skipped ? ` · ${r.skipped} already there` : ""}` : `Nothing new — ${r.skipped} stop${r.skipped === 1 ? " was" : "s were"} already on the schedule`);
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
  const usedAll = FREE_AI_IMPORTS_PER_TRIP === 2 ? "both free imports" : "the free AI imports";

  return (
    <Sheet
      open
      onClose={step === "reading" ? cancelReading : onClose}
      snapPoints={["half", "full"]}
      title={
        <span className="flex items-center gap-2">
          {step === "reading" ? "Reading your plan" : tab === "text" ? "Paste your plan" : "Import a plan"}
          {!ai && <span className="px-2 py-0.5 rounded-full bg-well text-muted t-label font-semibold">Offline reader</span>}
        </span>
      }
    >
      {step === "reading" ? (
        <div className="pb-4 animate-fade-up [animation-duration:0.2s]">
          <div className="relative overflow-hidden rounded-3xl bg-card shadow-lift border border-line/60 p-[18px]">
            <div className="flex items-center gap-2.5 mb-3.5">
              <span className="w-10 h-10 rounded-xl bg-danger-tint text-danger flex items-center justify-center shrink-0 t-label font-extrabold" style={{ fontSize: 10 }} aria-hidden>
                {sourceTag}
              </span>
              <div className="min-w-0">
                <p className="t-body font-bold text-ink truncate" style={{ fontSize: 14 }}>
                  {sourceName}
                </p>
                <p className="t-label text-muted" style={{ fontSize: 12 }}>
                  {ai ? "Reading with Orbit AI" : "Reading with the offline reader"}
                </p>
              </div>
            </div>
            <div aria-hidden>
              {[70, 100, 85, 55, 100, 65].map((w, i) => (
                <i key={i} className="imp-skel block h-[9px] my-[9px] rounded-md bg-well" style={{ width: `${w}%` }} />
              ))}
            </div>
            <div className="imp-scan" aria-hidden />
          </div>
          <ol className="mt-4 flex flex-col gap-2.5" aria-label="Progress">
            {STEPS.map((label, i) => {
              const done = progress > i;
              const active = progress === i;
              return (
                <li key={label} className={cn("flex items-center gap-2.5 t-body font-bold transition-opacity duration-300", done || active ? "text-ink" : "text-muted opacity-60")} style={{ fontSize: 14 }}>
                  <span className={cn("w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0", done ? "bg-success-tint text-success" : active ? "bg-success-tint" : "bg-well")}>
                    {done ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
                        <path pathLength={1} d="m5 12 5 5 9-10" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.4s" }} />
                      </svg>
                    ) : active ? (
                      <span className="w-3 h-3 rounded-full border-2 border-success border-t-transparent animate-spin" aria-hidden />
                    ) : null}
                  </span>
                  <span>
                    {i === 1 && ai ? "Reading days, stops & timings with AI" : label}
                    {done && <span className="sr-only"> — done</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-center t-label font-semibold text-muted min-h-4" aria-live="polite">
            {[detail, elapsed >= 5 ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}` : ""].filter(Boolean).join(" · ")}
          </p>
          <button type="button" onClick={cancelReading} className="mt-1 w-full min-h-11 t-label font-semibold text-muted hover:text-ink">
            Cancel
          </button>
        </div>
      ) : (
        <div className="pb-4 space-y-3.5">
          {!online ? (
            <div className="rounded-2xl bg-gold-50 border border-gold-200 p-3 flex items-start gap-2.5">
              <Icon name="wifiOff" className="w-4 h-4 shrink-0 mt-px text-gold-800" strokeWidth={2} />
              <p className="t-label font-semibold text-gold-800">You&apos;re offline. Day-wise plans with times still work; scanned PDFs and free-form brochures need internet for AI reading.</p>
            </div>
          ) : !ai ? (
            <p className="t-label font-semibold text-muted bg-well border border-line rounded-xl px-3 py-2">AI reading isn&apos;t connected on this build — the offline reader handles day-wise plans with times.</p>
          ) : null}

          {locked && (
            <div className="rounded-3xl bg-card shadow-lift border border-line/60 p-[22px] text-center animate-pop">
              <span className="mx-auto mb-2.5 w-14 h-14 rounded-2xl bg-gold-50 text-gold-800 flex items-center justify-center" aria-hidden>
                <Icon name="lock" className="w-[26px] h-[26px]" strokeWidth={2.2} />
              </span>
              <h3 className="t-title text-ink" style={{ fontSize: 17, fontWeight: 800 }}>
                You&apos;ve used {usedAll}
              </h3>
              <p className="mt-1.5 t-body text-muted" style={{ fontSize: 14 }}>
                Each trip gets {FREE_AI_IMPORTS_PER_TRIP} free AI imports. Orbit Pro or a Trip Pass removes the limit. Day-wise plans with times still work with the offline reader.
              </p>
              <button type="button" onClick={() => openUnlock(trip.id, "ai_import")} className="mt-3.5 w-full min-h-14 rounded-2xl bg-gold-400 hover:bg-gold-500 text-ongold t-body font-extrabold press pw-gold-shadow" style={{ fontSize: 16 }}>
                See Orbit Pro
              </button>
            </div>
          )}

          <input ref={fileInput} type="file" accept="application/pdf,.pdf,image/*,text/plain,.txt" className="hidden" onChange={onFile} aria-label="Itinerary file" />

          {tab === "pdf" ? (
            <div>
              <p className="t-body text-muted mb-3.5" style={{ fontSize: 14, lineHeight: 1.5 }}>
                {ai ? "Orbit's AI reads a booking PDF, a screenshot or a plan you paste, and builds the days for you." : "The offline reader finds days and times in a PDF or a plan you paste."}
              </p>
              <button
                type="button"
                onClick={() => pickFile("application/pdf,.pdf,image/*,text/plain,.txt")}
                className="imp-drop w-full rounded-3xl border-2 border-dashed border-orbit-200 hover:border-orbit-600 hover:bg-orbit-50 bg-card px-4 pt-[22px] pb-[18px] flex flex-col items-center text-center transition-colors"
              >
                <DocStack />
                <span className="block t-title text-ink" style={{ fontSize: 16, fontWeight: 800 }}>
                  {ai ? "Choose a PDF or screenshot" : "Choose an itinerary PDF"}
                </span>
                <span className="block t-label text-muted" style={{ fontSize: 12 }}>
                  {ai ? "Hotel, flight and tour bookings all work" : "Agent brochures, MakeMyTrip PDFs. Screenshots need AI reading."}
                </span>
              </button>
              <div className="my-3.5 flex items-center gap-2.5 t-label font-bold text-muted" style={{ fontSize: 12 }} aria-hidden>
                <span className="flex-1 h-px bg-line" />
                or
                <span className="flex-1 h-px bg-line" />
              </div>
              <div className="space-y-2">
                <RowButton
                  icon="copy"
                  title="Paste text"
                  sub="From notes, email or a chat"
                  onClick={() => {
                    setTab("text");
                    setError(null);
                  }}
                />
                <RowButton
                  icon="file"
                  title="Try a sample plan"
                  sub="Two days in Varanasi, to see how it works"
                  onClick={() => {
                    setText(SAMPLE);
                    setTab("text");
                    setError(null);
                  }}
                />
              </div>
              {freeTrip && ai && !locked && (
                <p className="mt-3 flex items-center justify-center gap-2 t-label font-bold text-muted" style={{ fontSize: 12 }}>
                  <span className="w-2 h-2 rounded-full bg-gold-400" aria-hidden />
                  <span className="w-2 h-2 rounded-full bg-gold-400" aria-hidden />
                  Free trips get {FREE_AI_IMPORTS_PER_TRIP} AI imports
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setTab("pdf");
                  setError(null);
                }}
                className="min-h-11 -ml-1 -my-1.5 px-1 t-label font-semibold text-muted hover:text-ink inline-flex items-center gap-1"
              >
                <Icon name="chevronLeft" className="w-3.5 h-3.5" /> Other ways to import
              </button>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={8}
                aria-label="Itinerary text"
                placeholder={"Paste a WhatsApp plan, e.g.\nDay 1 (Dec 18):\n07:15 AM - Flight Pune to Varanasi\n05:45 PM - Ganga Aarti"}
                className="w-full min-h-[170px] p-3.5 rounded-2xl bg-card border-[1.5px] border-line text-base font-medium text-ink leading-normal focus:outline-none focus:border-orbit-600 resize-none"
              />
              <div className="flex items-center justify-between gap-2 -mt-1">
                <button type="button" onClick={() => setText(SAMPLE)} className="min-h-11 t-label font-semibold text-orbit-600 hover:underline">
                  Use a sample plan
                </button>
                <span className="t-label font-semibold text-muted tabular-nums">{text.length ? `${text.length.toLocaleString("en-IN")} chars` : ""}</span>
              </div>
              <button type="button" disabled={!text.trim()} onClick={() => void start({ kind: "text", text })} className={navyCta}>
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

          <p className="t-label text-muted text-center px-2" style={{ fontSize: 12 }}>
            Days, timings, transport &amp; map pins are filled in for you. You check every stop before anything is added.
          </p>
        </div>
      )}
    </Sheet>
  );
}

/** The navy button the import sheets end with */
const navyCta =
  "w-full min-h-14 rounded-2xl bg-navy dark:bg-orbit-600 text-white t-body font-extrabold press imp-navy-shadow flex items-center justify-center gap-2 disabled:opacity-45 disabled:shadow-none";

/** A white row with an icon tile: another way in */
function RowButton({ icon, title, sub, onClick }: { icon: "copy" | "file"; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full min-h-[60px] rounded-2xl bg-card shadow-lift border border-line/60 px-3.5 py-3 flex items-center gap-3 text-left press">
      <span className="w-[38px] h-[38px] rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center shrink-0" aria-hidden>
        <Icon name={icon} className="w-[18px] h-[18px]" strokeWidth={2.2} />
      </span>
      <span className="min-w-0">
        <span className="block t-body font-bold text-ink" style={{ fontSize: 14 }}>
          {title}
        </span>
        <span className="block t-label text-muted" style={{ fontSize: 12 }}>
          {sub}
        </span>
      </span>
    </button>
  );
}

/** Three pages fanned out, the front one a PDF: the picker's big tile. They fan wider on hover and focus. */
function DocStack() {
  const page = (cls: string, tag?: boolean) => (
    <span className={cn("absolute left-1/2 top-1.5 -ml-[34px] w-[68px] h-[86px] rounded-xl bg-paper shadow-[0_6px_16px_rgba(20,33,61,0.18)] px-2 py-2.5 flex flex-col gap-[5px] transition-transform duration-500 [transition-timing-function:var(--ease-spring)]", cls)}>
      <i className="block h-1 w-3/5 rounded-full bg-orbit-500" />
      <i className="block h-1 rounded-full bg-line" />
      <i className="block h-1 rounded-full bg-line" />
      <i className="block h-1 w-4/5 rounded-full bg-line" />
      {tag && (
        <span className="absolute bottom-2 left-2 px-[5px] rounded bg-danger text-white t-label font-extrabold" style={{ fontSize: 9, lineHeight: "14px" }}>
          PDF
        </span>
      )}
    </span>
  );
  return (
    <span className="relative block h-24 w-[150px] mb-3" aria-hidden>
      {page("imp-d1 -rotate-[8deg] -translate-x-[30px]")}
      {page("imp-d3 rotate-[8deg] translate-x-[30px]")}
      {page("imp-d2", true)}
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
  const titleId = "import-review-title";

  return (
    <Overlay>
      <div className="absolute inset-0 z-[65] bg-stone-950/60 flex items-end" onClick={(e) => e.target === e.currentTarget && onBack()}>
        <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full h-[94%] bg-warmbg text-ink rounded-t-3xl shadow-2xl flex flex-col animate-sheet">
          <div className="shrink-0 px-[18px] pt-2.5">
            <div className="mx-auto mb-2.5 h-[5px] w-10 rounded-full bg-control/50" aria-hidden />
            <div className="flex items-center justify-between gap-3">
              <h2 id={titleId} className="t-headline text-ink">
                Check what I found
              </h2>
              <IconButton icon="x" label="Back to import options" tone="well" onClick={onBack} className="-my-1.5 -mr-1.5" />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-[18px] pt-3 pb-4">
            <div className="flex items-center justify-between gap-2.5 mb-1">
              <h3 className="t-title text-ink" style={{ fontSize: 17, fontWeight: 800 }}>
                I found {stops.length} stop{stops.length === 1 ? "" : "s"}
              </h3>
              <span className="t-label font-bold text-muted shrink-0" style={{ fontSize: 12 }}>
                Tap to leave one out
              </span>
            </div>
            <p className="t-label text-muted mb-3" style={{ fontSize: 12 }}>
              {draft.days.length} day{draft.days.length === 1 ? "" : "s"} · {stats.legs} transport leg{stats.legs === 1 ? "" : "s"}
              {stats.estimated > 0 && <span className="text-gold-800 font-semibold"> · {stats.estimated} timing{stats.estimated === 1 ? "" : "s"} estimated</span>}
              {stats.noTime > 0 && <span className="text-gold-800 font-semibold"> · {stats.noTime} with no time</span>}
              {reader === "ai" && (
                <>
                  {" "}
                  · AI can get details wrong, so check each stop.{" "}
                  <button type="button" onClick={() => setReporting(true)} className="font-semibold text-orbit-600 underline underline-offset-2">
                    Report a problem
                  </button>
                </>
              )}
            </p>

            <div className="rounded-card bg-card shadow-lift px-3 py-2.5 mb-2.5 space-y-2 t-label">
              <p className="font-semibold text-ink">
                Into <span className="text-orbit-600">{getTripUI(trip.id).nameFromPlan ? "a new trip" : trip.name}</span> · {lo === hi ? `Day ${lo}` : `Days ${lo}–${hi}`}
                {plan.by === "dates" ? " by date" : ""}
              </p>
              {!!draft.daysLeftOut && (
                <p className="text-gold-800 font-semibold leading-snug">
                  A trip can be up to {LIMITS.days} days. This plan is longer, so its last {draft.daysLeftOut === 1 ? "day is" : `${draft.daysLeftOut} days are`} left out.
                </p>
              )}
              {plan.canMoveStart && plan.draftStart && (
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <Checkbox checked={moveStart} onChange={setMoveStart} />
                  <span className="text-muted font-medium leading-snug">
                    Use the plan&apos;s dates — the trip moves to <b className="text-ink">{fmt(plan.draftStart)}</b>
                    {moveStart ? ` – ${fmt(planEndDate(trip, plan))}` : ""}
                  </span>
                </label>
              )}
              {plan.mismatch && !plan.canMoveStart && plan.draftStart && <p className="text-gold-800 font-semibold leading-snug">The plan starts {fmt(plan.draftStart)}, outside this trip&apos;s dates — days are matched by number instead.</p>}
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
              const target = plan.targets[dayIdx];
              const planned = trip.days[target - 1]?.stops.length ?? 0;
              const sub = [d.stay ? `Stay: ${d.stay}` : "", planned ? `Adds to ${planned} planned stop${planned === 1 ? "" : "s"}` : "This day is empty now"].filter(Boolean).join(" · ");
              let prev: ReviewStop | null = null;
              return (
                <section key={dayIdx} className="rounded-card bg-card shadow-lift px-3 py-1.5 mb-2.5" aria-label={`Day ${target}`}>
                  <div className="py-1.5 min-w-0">
                    <b className="block t-body font-bold text-ink truncate">
                      {targetLabel(trip, plan, target)}
                      {d.title ? ` · ${d.title}` : ""}
                    </b>
                    <span className="block t-label text-muted" style={{ fontSize: 12 }}>
                      {sub}
                    </span>
                  </div>
                  <div className="stagger">
                    {dayStops.map((s, i) => {
                      const from = prev;
                      if (s.included && s.coords) prev = s;
                      return (
                        <div key={s.key} className="border-t border-line" style={{ "--i": Math.min(before + i, 14) } as CSSProperties}>
                          <ReviewRow s={s} from={from} editing={editing === s.key} onEdit={(on) => setEditing(on ? s.key : null)} update={(p) => update(s.key, p)} />
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          <div className="shrink-0 px-[18px] pt-3.5 pb-[max(18px,var(--safe-b))] border-t border-line bg-warmbg space-y-3">
            {saveVault !== null && (
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="min-w-0">
                  <span className="block t-label font-semibold text-ink truncate">Save the original PDF to the Vault</span>
                  <span className="block t-label text-muted">Shared with everyone on the trip · saved offline</span>
                </span>
                <Checkbox checked={saveVault} onChange={setSaveVault} label="Save original PDF to Document Vault" />
              </label>
            )}
            <button type="button" onClick={onImport} disabled={busy || !included.length} className={navyCta} style={{ fontSize: 16 }}>
              {busy ? "Adding…" : included.length ? `Add ${included.length} stop${included.length === 1 ? "" : "s"} to the trip` : "Pick at least one stop"}
            </button>
          </div>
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

function kmText(a: LatLng, b: LatLng): string {
  // In km or miles, as this device shows distances everywhere else (lib/units.ts)
  const unit = getDistanceUnit();
  return `${inUnit(haversineKm(a, b) * ROAD_FACTOR, unit).toLocaleString()} ${unitWord(unit)} from the stop before`;
}

/** One stop: tap the row to leave it out (or back in), the pencil to change it */
function ReviewRow({ s, from, editing, onEdit, update }: { s: ReviewStop; from: ReviewStop | null; editing: boolean; onEdit: (on: boolean) => void; update: (p: Partial<ReviewStop>) => void }) {
  const mode = MODE_META[s.mode];
  const isLeg = s.mode !== "stop";
  const cycle = () => update({ mode: TRANSPORT_MODES[(TRANSPORT_MODES.indexOf(s.mode) + 1) % TRANSPORT_MODES.length] });
  const pin = s.pin === "found" ? "" : s.pin === "looking" ? "Finding pin…" : s.pin === "offline" ? "Pin when online" : "No map pin";
  const where = s.coords && from?.coords ? kmText(from.coords, s.coords) : pin;
  const meta = [isLeg ? mode.label : "", s.note, where].filter(Boolean).join(" · ");
  return (
    <div>
      <div className="flex items-center gap-1">
        <button type="button" role="checkbox" aria-checked={s.included} onClick={() => update({ included: !s.included })} className="flex-1 min-w-0 min-h-[52px] py-1.5 flex items-center gap-3 text-left">
          <span className={cn("w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors duration-200", s.included ? "bg-navy border-navy dark:bg-orbit-600 dark:border-orbit-600" : "border-navy dark:border-orbit-600")} aria-hidden>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <path pathLength={1} d="m5 12 5 5 9-10" stroke="white" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" style={{ strokeDasharray: 1, strokeDashoffset: s.included ? 0 : 1, transition: "stroke-dashoffset 0.35s" }} />
            </svg>
          </span>
          <span className={cn("relative min-w-0 flex-1 transition-opacity duration-300", !s.included && "opacity-50")}>
            <b className={cn("block t-body font-bold text-ink", !s.included && "line-through decoration-muted decoration-2")}>
              <span className={cn("tabular-nums", s.estimated && "text-gold-800")}>{s.noTime ? "No time" : fmtTime(s.time)}</span>
              {s.estimated && !s.noTime && <span className="sr-only"> (estimated)</span>} · {s.place || "Unnamed stop"}
            </b>
            {meta && (
              <span className="block t-label text-muted truncate" style={{ fontSize: 12 }}>
                {meta}
              </span>
            )}
          </span>
        </button>
        <IconButton icon="pencil" label={`Change ${s.place || "this stop"}`} tone="plain" iconClassName="w-[18px] h-[18px]" onClick={() => onEdit(!editing)} aria-expanded={editing} className="-mr-2" />
      </div>

      {editing && (
        <div className="pb-3 pl-9 space-y-2 animate-fade-up [animation-duration:0.18s]">
          <div className="flex items-center gap-2">
            <input
              type="time"
              autoFocus
              value={s.noTime ? "" : s.time}
              aria-label={`Time for ${s.place}`}
              onChange={(e) => e.target.value && update({ time: e.target.value, estimated: false, noTime: undefined })}
              onKeyDown={(e) => e.key === "Enter" && onEdit(false)}
              className="min-h-11 px-2.5 rounded-xl bg-warmbg border border-control text-base font-semibold text-ink focus:outline-none focus:border-orbit-600"
            />
            <button
              type="button"
              onClick={cycle}
              aria-label={`Transport: ${mode.label} — tap to change`}
              className={cn("min-h-11 px-3 rounded-xl border t-label font-semibold flex items-center gap-1.5 transition active:scale-95", isLeg ? "bg-orbit-50 text-orbit-700 border-orbit-200" : "bg-well text-muted border-line")}
            >
              <span aria-hidden>{mode.icon}</span>
              {mode.label}
              <Icon name="rotate" className="w-3.5 h-3.5 opacity-60" />
            </button>
          </div>
          <input
            value={s.place}
            onChange={(e) => update({ place: e.target.value, placeEn: undefined, noteEn: undefined })}
            maxLength={80}
            aria-label="Stop name"
            className="w-full min-h-11 px-3 rounded-xl bg-warmbg border border-control text-base font-semibold text-ink focus:outline-none focus:border-orbit-600"
          />
          <input
            value={s.note}
            onChange={(e) => update({ note: e.target.value, noteEn: undefined })}
            maxLength={140}
            placeholder="Add a note"
            aria-label={`Note for ${s.place}`}
            className="w-full min-h-11 px-3 rounded-xl bg-warmbg border border-control text-base font-medium text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600"
          />
          <button type="button" onClick={() => onEdit(false)} className="min-h-11 px-4 rounded-xl bg-orbit-50 text-orbit-700 t-label font-bold">
            Done
          </button>
        </div>
      )}
    </div>
  );
}

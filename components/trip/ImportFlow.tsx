"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { track } from "@/lib/analytics";
import { hasDates, toISODate, tripEndISO } from "@/lib/dates";
import { nearestKnownCoords } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { aiConfigured, aiExtract, type AiError } from "@/lib/import/ai";
import { plainProblem } from "@/lib/import/aiErrors";
import { applyImport } from "@/lib/import/apply";
import { withoutDateTitles } from "@/lib/import/dateTitles";
import { draftStats, nameForPlan, type ImportDraft } from "@/lib/import/draft";
import { MAX_IMAGES, MAX_IMAGES_TOTAL_B64 } from "@/lib/import/gemini";
import { parseItineraryText } from "@/lib/import/parse";
import { dayOf } from "@/lib/import/review";
import { imageToJpeg, needsPageImages, readPdfText, renderPdfPages } from "@/lib/import/pdf";
import { matchPins } from "@/lib/import/pins";
import { formatBytes } from "@/lib/money";
import { openUnlock } from "@/lib/paywall";
import { FREE_AI_IMPORTS_PER_TRIP, tripHasPro } from "@/lib/plans";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import type { SharedIn } from "@/lib/shareIn";
import type { TripDoc } from "@/lib/types";
import { getTripUI, useTripUI } from "@/lib/ui-state";
import { PaperButton, RoundButton } from "../paper";
import { ReportSheet } from "../safety/ReportSheet";
import { FullPage } from "../screens/newtrip/FullPage";
import { useQuiet } from "../screens/newtrip/useQuiet";
import { toast, toastError } from "../ui/Toast";
import "../screens/newtrip/newtrip.css";
import { CheckStep, useChecked } from "./import/CheckStep";
import "./import/import.css";
import type { PdfSource, PinState, ReviewStop, Source, Trouble } from "./import/model";
import { FailStep, PasteStep, PickStep, ReadingStep, type PickFiles } from "./import/steps";
import { useTripData } from "./TripContext";

/** How long the pin search may run: about 2.5 s a stop (three are looked up at a time), from 20 s up to 2 minutes. */
export function pinSearchMs(stops: number): number {
  return Math.min(120_000, Math.max(20_000, stops * 2500));
}

type Reader = "ai" | "offline";
type Step = "pick" | "paste" | "reading" | "review" | "fail";

const MAX_FILE = 25 * 1024 * 1024;
const NO_DRAFT: ImportDraft = { title: "", days: [] };

const SAMPLE = `Day 1 (Dec 18):
07:15 AM - IndiGo 6E-412 flight Pune to Varanasi
02:00 PM - Check-in Assi Ghat Heritage Stay - Pre-booked airport cab
05:45 PM - Dashashwamedh Ghat Ganga Aarti

Day 2 (Dec 19):
05:30 AM - Sunrise Private Boat Ride (Assi to Manikarnika)
08:30 AM - Kashi Vishwanath Sugam Darshan - Gate 4, no phones
Evening: Kashi Chaat Bhandar`;

const FILES = "application/pdf,.pdf,image/*,text/plain,.txt";
const linesOf = (text: string) => text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l, i, all) => l.trim() || (i > 0 && all[i - 1].trim()));

/**
 * Import a plan: a travel agent's PDF, photos of a page or a pasted message. Orbit's AI reads it on the server, or
 * the offline reader on this phone; then every stop is checked before it goes into the trip.
 */
export function ImportFlow({ onClose, onRead, fromDoc, shared }: { onClose: () => void; /** `shared` itself went into the plan, or was put in the Vault to import later: it needs no keeping any more */ onRead?: () => void; fromDoc?: TripDoc; /** Shared to Orbit from another app, or kept with the trip since it was made */ shared?: SharedIn }) {
  const { trip, user } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const online = useOnline();
  const ai = aiConfigured() && online;
  const [step, setStep] = useState<Step>(fromDoc || shared ? "reading" : "pick");
  /** The server said this free trip's AI imports are used up */
  const [locked, setLocked] = useState(false);
  const [text, setText] = useState("");
  /** Something about the choice itself: the wrong kind of file, too big, nothing pasted */
  const [error, setError] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<Trouble>({ message: "" });
  const [progress, setProgress] = useState(0);
  /** What the reading step is doing right now, and for how long (long plans take a while) */
  const [detail, setDetail] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [source, setSource] = useState<Source | null>(null);
  /** The words that were read, line by line, when there are any to show */
  const [lines, setLines] = useState<string[]>([]);
  const [draft, setDraft] = useState<ImportDraft>(NO_DRAFT);
  const [reader, setReader] = useState<Reader>("offline");
  const [stops, setStops] = useState<ReviewStop[]>([]);
  const [moveStart, setMoveStart] = useState(true);
  const [saveVault, setSaveVault] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const run = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const { settle, onClickCapture } = useQuiet();
  const checked = useChecked(trip, draft, stops, moveStart);

  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => {
    if (step !== "reading") return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [step]);
  // Each step starts at its top, with its heading read out
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    // "Read it" and "Add 5 stops" stand in the same spot: a double tap must not add a plan nobody has looked at
    settle();
    scroller.current?.scrollTo({ top: 0 });
    if (step !== "paste") scroller.current?.querySelector<HTMLElement>("[data-page-head]")?.focus({ preventScroll: true });
  }, [step]);

  function fail(t: Trouble) {
    setTrouble({ ...t, message: plainProblem(t.message) });
    setStep("fail");
  }

  // Vault → "Import to Plan"
  const started = useRef(false);
  useEffect(() => {
    if (!fromDoc || started.current) return;
    started.current = true;
    void (async () => {
      const blob = fromDoc.file ? await repo().getBlob(fromDoc.file.blobKey) : undefined;
      if (!blob) {
        fail({ message: "This document's file isn't on this phone. Open it in the Vault first, with a connection.", kind: "pdf" });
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
    setLines(src.kind === "text" ? linesOf(src.text) : []);
    setError(null);
    setLocked(false);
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
        if (r.hasText) setLines(linesOf(r.text));
        // Scanned pages, or an Indian-script PDF whose text layer can't be trusted for spelling
        const indic = !scanned && needsPageImages(pdfText);
        if ((scanned || indic) && useAi) images = await renderPdfPages(src.file, indic ? MAX_IMAGES : 6, indic ? 1000 : 1100, MAX_IMAGES_TOTAL_B64, (n, of) => setDetail(`Preparing page ${n} of ${of}`));
        setDetail(images.length > 4 ? "Long plans can take up to 2 minutes" : "");
      } else if (src.kind === "image") {
        scanned = true;
        if (useAi) images = await pagesOf(src.files);
      } else pdfText = src.text;
      if (ctrl.signal.aborted) return;
      setProgress(1);

      let result: ImportDraft | null = null;
      let by: Reader = "offline";
      let aiProblem = "";
      let proBlocked = false;
      /** The AI could not be asked at all: nothing is wrong with the file */
      let wait: Trouble["wait"] = useAi ? undefined : navigator.onLine ? "today" : "soon";
      if (useAi && (pdfText || images.length)) {
        try {
          result = await aiExtract(images.length ? { images, text: pdfText || undefined } : { text: pdfText }, { startDate: hasDates(trip) ? trip.startDate : undefined, tripName: trip.name, tripId: trip.id }, ctrl.signal);
          by = "ai";
          track("ai_import_used", { plan: trip.plan ?? "none" });
        } catch (e) {
          if (ctrl.signal.aborted) return;
          aiProblem = (e as Error).message;
          const code = (e as AiError).code;
          // "You've used today's 25 AI imports", "AI is resting for today"; the other "busy" is over in a few minutes
          wait = code === "off" || (code === "busy" && /\btoday\b/i.test(aiProblem)) ? "today" : code === "busy" || code === "network" ? "soon" : undefined;
          if ((e as AiError).code === "pro") {
            proBlocked = true;
            track("pro_feature_blocked", { feature: "ai_import" });
          }
        }
      }
      const hasStops = (d: ImportDraft | null) => !!d?.days.some((x) => x.stops.length);
      if (!hasStops(result) && pdfText) {
        const local = hasDates(trip) ? parseItineraryText(pdfText, trip.startDate, { end: tripEndISO(trip) }) : parseItineraryText(pdfText, toISODate(new Date()));
        if (hasStops(local)) {
          result = local;
          by = "offline";
        }
      }
      if (ctrl.signal.aborted) return;
      if (!result || !hasStops(result)) {
        const photo = src.kind === "image";
        const what = src.kind === "text" ? "this text" : photo ? "this photo" : "this PDF";
        let message: string;
        if (scanned && !useAi) message = navigator.onLine ? `${photo ? "Photos" : "Scanned PDFs"} need Orbit's AI, which isn't available right now.` : `${photo ? "Photos" : "Scanned PDFs"} need a connection to read.`;
        else if (!navigator.onLine) message = `No days and times found in ${what}. With a connection, Orbit's AI can read it.`;
        else message = aiProblem || `No days and times found in ${what}. Paste the plan as text, one stop to a line, like “7:15 AM Flight to Rome”.`;
        // The reader on the phone takes words only: no use to somebody with a photo
        if (wait === "today" && scanned) message = `${message.split(/\s+—\s+/)[0].replace(/[.!]$/, "")}. A plan you paste, with days and times, still works.`;
        // Without the AI a plan in words was still looked at: then it is the file after all
        fail({ message, kind: src.kind, saveable: src.kind === "pdf" && !src.doc ? src : undefined, wait: scanned || aiProblem ? wait : undefined });
        if (proBlocked) {
          setLocked(true);
          openUnlock(trip.id, "ai_import");
        }
        return;
      }
      if (aiProblem && by === "offline") toast(`${plainProblem(aiProblem)} Read on this phone instead`, proBlocked ? { label: "Unlock", run: () => openUnlock(trip.id, "ai_import") } : undefined);
      setProgress(2);

      const review: ReviewStop[] = result.days.flatMap((d, dayIdx) => d.stops.map((s) => ({ ...s, key: newId(), dayIdx, included: true, coords: null, pin: (navigator.onLine ? "looking" : "offline") as PinState })));
      setDraft(withoutDateTitles(result));
      setReader(by);
      setStops(review);
      // An itinerary kept since its trip was made: the agency picked that trip's dates, whatever the plan is dated
      setMoveStart(!onRead);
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
      fail({ message: (e as Error).message || "Orbit couldn't open that file.", kind: src.kind, saveable: src.kind === "pdf" && !src.doc ? src : undefined });
    }
  }

  /** Several photos are the pages of one plan: as many as the AI takes in one go */
  async function pagesOf(files: Blob[]): Promise<string[]> {
    const pages: string[] = [];
    let total = 0;
    for (const [i, f] of files.slice(0, MAX_IMAGES).entries()) {
      if (files.length > 1) setDetail(`Preparing photo ${i + 1} of ${Math.min(files.length, MAX_IMAGES)}`);
      const jpeg = await imageToJpeg(f);
      if (total + jpeg.length > MAX_IMAGES_TOTAL_B64) break;
      total += jpeg.length;
      pages.push(jpeg);
    }
    setDetail("");
    if (pages.length < files.length) toast(`Reading the first ${pages.length} photos`);
    return pages;
  }

  // Shared from another app: read it straight away
  useEffect(() => {
    if (!shared || started.current) return;
    started.current = true;
    if (shared.text) {
      // "Paste" shows it again when it could not be read, to put it right
      setText(shared.text);
      void start({ kind: "text", text: shared.text });
    }
    else if (shared.file) takeFile(shared.file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    const photos = files.filter((f) => f.type.startsWith("image/"));
    if (photos.length > 1 && photos.length === files.length) {
      const big = photos.find((f) => f.size > MAX_FILE);
      if (big) return refuse(`${big.name} is ${formatBytes(big.size)}. The limit is 25 MB.`);
      void start({ kind: "image", files: photos, name: `${photos.length} photos` });
    } else if (files[0]) takeFile(files[0]);
  }
  /** Said where a file is chosen: nothing was read yet */
  function refuse(message: string) {
    if (step === "fail") setTrouble((t) => ({ ...t, message }));
    else {
      setError(message);
      setStep("pick");
    }
  }

  function takeFile(file: File) {
    if (file.size > MAX_FILE) return refuse(`That file is ${formatBytes(file.size)}. The limit is 25 MB.`);
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isPdf) void start({ kind: "pdf", file, name: file.name });
    else if (file.type.startsWith("image/")) void start({ kind: "image", files: [file], name: file.name || "Photo" });
    else if (file.type.startsWith("text/") || /\.txt$/i.test(file.name)) void file.text().then((t) => start({ kind: "text", text: t }));
    else refuse("Orbit reads PDFs, photos and text files.");
  }

  async function saveToVault(src: PdfSource, details: string): Promise<void> {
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

  /** Back, Escape and Android's back button */
  function back() {
    if (busy) return;
    run.current?.abort();
    if (step === "pick" || fromDoc) onClose();
    else setStep("pick");
  }

  const pickFiles: PickFiles = (accept, several) => {
    const el = fileInput.current;
    if (!el) return;
    el.accept = accept;
    el.multiple = !!several;
    el.click();
  };
  const paste = (sample?: boolean) => {
    if (sample) setText(SAMPLE);
    setError(null);
    setStep("paste");
  };
  function readPasted() {
    if (!text.trim()) return setError("Paste or type your plan first.");
    void start({ kind: "text", text });
  }
  /** Nothing could be read: the plan is made by hand. A trip made only for this import stays then */
  function addByHand() {
    setUI({ nameFromPlan: false, planView: "plan", addStopDay: 1 });
    onClose();
  }
  async function keepPdf() {
    if (!trouble.saveable) return;
    try {
      await saveToVault(trouble.saveable, "Saved to import later. Open it to read it into the plan");
      setUI({ nameFromPlan: false });
      if (isShared()) onRead?.();
      toast("PDF saved in the Vault. Import it from there");
      onClose();
    } catch (e) {
      toastError((e as Error).message);
    }
  }

  /** What is being read is what this was opened with, not another file picked instead */
  const isShared = () => !!shared && !!source && (source.kind === "text" ? !!shared.text : source.kind === "pdf" ? source.file === shared.file : source.files[0] === shared.file);

  async function bringIn() {
    const { plan, ticked } = checked;
    setBusy(true);
    try {
      const picked = ticked.map((s) => ({ day: dayOf(s, plan), time: s.time, place: s.place, note: s.note, placeEn: s.placeEn, noteEn: s.noteEn, mode: s.mode, estimated: s.estimated, noTime: s.noTime, coords: s.coords, mapQuery: s.mapQuery }));
      const r = applyImport(trip, draft, plan, picked);
      const name = getTripUI(trip.id).nameFromPlan ? nameForPlan(draft, r.startDate) : trip.name;
      await repo().updateTrip(
        trip.id,
        {
          days: r.days,
          ...(name !== trip.name ? { name } : {}),
          ...(r.startDate !== trip.startDate ? { startDate: r.startDate } : {}),
          ...(draft.language && !trip.planLanguage ? { planLanguage: draft.language } : {}),
        },
        trip,
      );
      setUI({ nameFromPlan: false });
      // The stops are saved by now: a file that can't be kept is said on its own, not as a failed import
      const vaultFailed =
        saveVault && source?.kind === "pdf" && !source.doc
          ? await saveToVault(source, `Imported ${r.added} stop${r.added === 1 ? "" : "s"} into the plan`)
              .then(() => false)
              .catch(() => true)
          : false;
      if (isShared()) onRead?.();
      run.current?.abort();
      setUI({ day: r.firstDay ?? 1 });
      switchTab(trip.id, "itinerary");
      const there = r.skipped === 1 ? "1 was there already" : `${r.skipped} were there already`;
      if (vaultFailed) toastError(`${r.added} stop${r.added === 1 ? " is" : "s are"} in ${name}, but the PDF couldn't be kept in the Vault. You can add it there yourself.`);
      else toast(r.added ? `${r.added} stop${r.added === 1 ? "" : "s"} added to ${name}${r.skipped ? `. ${there}` : ""}` : `Nothing new. ${there}`);
      onClose();
    } catch (e) {
      toastError(`Couldn't import: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const stats = useMemo(() => draftStats(draft), [draft]);
  const sample = () => paste(true);
  return (
    <FullPage labelledBy="im-title" onBack={back} onClickCapture={onClickCapture}>
      <div ref={scroller} className="nt-scroll">
        <div className="pp-bar pp-bar-on nt-bar im-bar">
          <RoundButton label={step === "reading" ? "Stop reading" : step === "pick" || fromDoc ? "Close" : "Back to the start"} icon="chevronLeft" onClick={back} />
          <p className="pp-bar-title">Import a plan</p>
        </div>
        <div className="im-body">
          {step === "pick" && <PickStep online={online} ai={ai} freeImports={ai && !tripHasPro(trip) ? FREE_AI_IMPORTS_PER_TRIP : null} error={error} onFiles={pickFiles} onPaste={() => paste()} onSample={sample} />}
          {step === "paste" && (
            <PasteStep
              text={text}
              onText={(t) => {
                setText(t);
                setError(null);
              }}
              error={error}
              onSample={() => {
                setText(SAMPLE);
                setError(null);
              }}
            />
          )}
          {step === "reading" && <ReadingStep source={source ?? (fromDoc ? { kind: "pdf", file: new Blob(), name: fromDoc.title } : null)} lines={lines} stage={progress} detail={detail} elapsed={elapsed} ai={ai} onCancel={back} />}
          {step === "fail" && <FailStep trouble={trouble} locked={locked} imports={FREE_AI_IMPORTS_PER_TRIP} onUnlock={() => openUnlock(trip.id, "ai_import")} onFiles={pickFiles} onPaste={() => paste()} onAgain={source && trouble.wait === "soon" ? () => void start(source) : undefined} onAdd={addByHand} onSave={trouble.saveable ? keepPdf : null} />}
          {step === "review" && (
            <CheckStep
              trip={trip}
              draft={draft}
              byAi={reader === "ai"}
              stops={stops}
              update={(key, patch) => setStops((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)))}
              checked={checked}
              source={source}
              lines={lines}
              newTrip={getTripUI(trip.id).nameFromPlan}
              moveStart={moveStart}
              onMoveStart={setMoveStart}
              saveVault={source?.kind === "pdf" && !source.doc ? saveVault : null}
              onSaveVault={setSaveVault}
              onReport={() => setReporting(true)}
              onSettle={settle}
            />
          )}
        </div>
      </div>
      {step === "paste" && (
        <div className="pp-dock">
          <PaperButton tone="navy" onClick={readPasted}>
            Read it
          </PaperButton>
        </div>
      )}
      {step === "review" && (
        <div className="pp-dock">
          <PaperButton tone="navy" loading={busy} disabled={!checked.count} onClick={() => void bringIn()}>
            {busy ? "Adding" : checked.count ? `Add ${checked.count} stop${checked.count === 1 ? "" : "s"}` : checked.there.size ? "Nothing new to add" : "Nothing ticked"}
          </PaperButton>
        </div>
      )}
      <input ref={fileInput} type="file" accept={FILES} className="hidden" onChange={onFile} aria-label="Your plan's file" />
      {reporting && (
        <ReportSheet
          target={{ kind: "ai-import", tripId: trip.id, targetId: "", targetUserId: null, summary: `${draft.title || trip.name}: ${draft.days.length} days, ${stats.stops} stops${draft.language ? `, ${draft.language}` : ""}`, title: "Report a problem with this plan" }}
          onClose={() => setReporting(false)}
        />
      )}
    </FullPage>
  );
}

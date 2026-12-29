import { track } from "@/lib/analytics";
import { addDays, hasDates, toISODate } from "@/lib/dates";
import { aiConfigured, aiExtract, type AiError } from "@/lib/import/ai";
import { plainProblem } from "@/lib/import/aiErrors";
import { withoutDateTitles } from "@/lib/import/dateTitles";
import { hasStops, type ImportDraft } from "@/lib/import/draft";
import { MAX_IMAGES, MAX_IMAGES_TOTAL_B64 } from "@/lib/import/gemini";
import { readText, withText } from "@/lib/import/read";
import { imageToJpeg, needsPageImages, readPdfText, renderPdfPages } from "@/lib/import/pdf";
import { formatBytes } from "@/lib/money";
import type { SharedIn } from "@/lib/shareIn";
import type { Trip } from "@/lib/types";

/**
 * Reads an itinerary before its trip exists, or right after it was made (waiting.ts), with the same readers as "Import a plan" on a trip
 * (components/trip/ImportFlow.tsx): Orbit AI through the server, and the reader on the phone when that is
 * offline, not set up or used up for the day.
 */
export type PlanSource = { kind: "pdf" | "image"; file: File; name: string } | { kind: "text"; text: string; name: string; /** What to call the trip when the text itself doesn't say */ title?: string };

export interface PlanRead {
  draft: ImportDraft;
  by: "ai" | "offline";
  /** The AI could not read it and the phone's own reader did: what the AI said */
  aiProblem?: string;
}

/**
 * Nothing could be read. `later`: the same file can wait for its trip. A trip has more AI reads in a day, may be
 * online by then, and can keep a PDF nobody could read in the Vault. `full`: the AI itself said it has no room now
 * for a plan without a trip, so waiting for the trip is the way on and nobody has to be asked.
 */
export class ReadProblem extends Error {
  constructor(
    message: string,
    readonly later: boolean,
    readonly full = false,
  ) {
    super(message);
  }
}

/** How long the search for map pins may run: about 2.5 s a stop, from 20 s up to 2 minutes (as on a trip's own import) */
export const pinSearchMs = (stops: number): number => Math.min(120_000, Math.max(20_000, stops * 2500));

const MAX_FILE = 25 * 1024 * 1024;

/** The picked file as something to read, or what is wrong with it. */
export async function sourceOf(file: File): Promise<PlanSource> {
  if (file.size > MAX_FILE) throw new ReadProblem(`That file is ${formatBytes(file.size)}. The limit is 25 MB.`, false);
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return { kind: "pdf", file, name: file.name };
  if (file.type.startsWith("image/")) return { kind: "image", file, name: file.name || "Photo" };
  if (file.type.startsWith("text/") || /\.txt$/i.test(file.name)) return { kind: "text", text: await file.text(), name: file.name };
  throw new ReadProblem("Pick a PDF, a photo or a .txt file.", false);
}

/** The source as the trip's own import takes it (lib/shareIn.ts). */
export function asShared(src: PlanSource): SharedIn {
  return src.kind === "text" ? { text: src.text, label: src.name } : { file: src.file, label: src.name };
}

export async function readPlan(src: PlanSource, opts: { signal: AbortSignal; onDetail: (text: string) => void; /** The trip it is for, once there is one: it then counts among that trip's reads */ trip?: Pick<Trip, "id" | "name" | "startDate" | "plan"> }): Promise<PlanRead> {
  const { signal, onDetail, trip } = opts;
  const useAi = aiConfigured() && navigator.onLine;
  // Dates written without a year are read as the coming ones
  const today = toISODate(new Date());
  let text = "";
  let images: string[] = [];
  let scanned = false;
  if (src.kind === "text") text = src.text;
  else if (src.kind === "pdf") {
    const r = await readPdfText(src.file);
    text = r.text;
    scanned = !r.hasText;
    // Scanned pages, or an Indian-script PDF whose text layer can't be trusted for spelling
    const indic = !scanned && needsPageImages(text);
    if ((scanned || indic) && useAi) images = await renderPdfPages(src.file, MAX_IMAGES, indic ? 1000 : 1100, MAX_IMAGES_TOTAL_B64, (n, of) => onDetail(`Preparing page ${n} of ${of}`));
    onDetail(images.length > 4 ? "Long plans can take up to 2 minutes" : "");
  } else {
    scanned = true;
    if (useAi) images = [await imageToJpeg(src.file)];
  }
  signal.throwIfAborted();

  let draft: ImportDraft | null = null;
  let aiProblem = "";
  let full = false;
  if (useAi && (text || images.length)) {
    try {
      draft = await aiExtract(images.length ? { images, text: text || undefined } : { text }, trip ? { startDate: hasDates(trip) ? trip.startDate : undefined, tripName: trip.name, tripId: trip.id } : { startDate: today, tripName: "" }, signal);
      track("ai_import_used", { plan: trip?.plan ?? "none" });
    } catch (e) {
      signal.throwIfAborted();
      aiProblem = plainProblem((e as AiError).message);
      full = (e as AiError).code === "busy";
    }
  }
  signal.throwIfAborted();
  const end = { end: toISODate(addDays(new Date(), 365)) };
  if (hasStops(draft)) return { draft: withoutDateTitles(withText(draft!, text, trip && hasDates(trip) ? trip.startDate : today, end)), by: "ai" };
  if (text) {
    const local = readText(text, today, end);
    if (hasStops(local)) return { draft: withoutDateTitles(local), by: "offline", ...(aiProblem ? { aiProblem } : {}) };
  }

  const what = src.kind === "text" ? "this text" : src.kind === "image" ? "this photo" : "this PDF";
  const many = src.kind === "image" ? "Photos" : "Scanned PDFs";
  if (scanned && !useAi) throw new ReadProblem(navigator.onLine ? `${many} need Orbit AI, which isn't connected yet.` : `${many} need internet to read.`, src.kind === "pdf" || !navigator.onLine);
  if (!navigator.onLine) throw new ReadProblem(`Orbit couldn't find days and times in ${what} offline. Reading with AI needs internet.`, true);
  throw new ReadProblem(aiProblem || `Orbit couldn't find days and times in ${what}. Try pasting the plan as text, one stop on each line, like "07:15 AM - Flight to Varanasi".`, src.kind === "pdf" || !!aiProblem, full);
}

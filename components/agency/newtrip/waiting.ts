import { addPlan, stopsOf } from "@/lib/clientTrip";
import { newId } from "@/lib/ids";
import { aiConfigured } from "@/lib/import/ai";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import type { SharedIn } from "@/lib/shareIn";
import type { AppUser, Trip } from "@/lib/types";
import { forgetWaitingPlan, patchWaitingPlan, setWaitingPlan, waitingPlan, type WaitingPlan } from "@/lib/waitingPlan";
import { toast, toastError } from "../../ui/Toast";
import { asShared, readPlan, type PlanSource } from "./readPlan";

/**
 * An itinerary that waits for its trip (lib/waitingPlan.ts says which trip): kept on this phone when the trip is
 * made, read into the trip at once when Orbit AI can be reached, and otherwise waiting on the trip's Manage and
 * Plan until someone reads it or throws it away.
 */

/** Keeps the file or the text with its trip, on this phone only. */
export async function keepForTrip(tripId: string, uid: string, src: PlanSource): Promise<void> {
  const blobKey = `wait-${tripId}-${newId()}`;
  await repo().putBlob(blobKey, src.kind === "text" ? new Blob([src.text], { type: "text/plain" }) : src.file, { phoneOnly: true });
  drop(tripId);
  setWaitingPlan({ tripId, uid, name: src.name, kind: src.kind, blobKey, at: Date.now() });
}

function drop(tripId: string) {
  for (const key of forgetWaitingPlan(tripId)) void repo().deleteBlob(key).catch(() => undefined);
}

/** It was read into the trip, or thrown away. */
export const dropWaiting = drop;

async function sourceFor(p: WaitingPlan): Promise<PlanSource | null> {
  const blob = await repo().getBlob(p.blobKey).catch(() => undefined);
  if (!blob) return null;
  if (p.kind === "text") return { kind: "text", text: await blob.text(), name: p.name };
  return { kind: p.kind, file: new File([blob], p.name, { type: blob.type || (p.kind === "pdf" ? "application/pdf" : "image/jpeg") }), name: p.name };
}

/** The waiting file or text, for the trip's own import; null when it is not on this phone any more. */
export async function openWaiting(tripId: string, uid: string): Promise<SharedIn | null> {
  const p = waitingPlan(tripId, uid);
  const src = p && (await sourceFor(p));
  return src ? asShared(src) : null;
}

/** The trip as it is now, changes on this phone included. Null when it is gone or doesn't answer. */
function tripNow(tripId: string): Promise<Trip | null> {
  return new Promise((resolve) => {
    let off: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const end = (t: Trip | null) => {
      clearTimeout(timer);
      resolve(t);
      // The first answer can arrive before listenTrip() returns
      setTimeout(() => off?.(), 0);
    };
    timer = setTimeout(() => end(null), 15_000);
    off = repo().listenTrip(tripId, (t) => {
      if (t) return end(t);
      // "Not there" can be this phone's own answer, before the server's: that one gets a moment
      clearTimeout(timer);
      timer = setTimeout(() => end(null), 4000);
    });
  });
}

export async function keepPdf(trip: Trip, user: AppUser, file: File, stops: number): Promise<void> {
  const id = newId();
  const blobKey = `doc-${trip.id}-${id}-${Date.now().toString(36)}`;
  await repo().putBlob(blobKey, file);
  await repo().add(trip.id, "docs", {
    id,
    tripId: trip.id,
    title: file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 60) || "Itinerary",
    category: "Itinerary & Plans",
    stopId: null,
    day: null,
    code: "",
    details: `Imported ${stops} stop${stops === 1 ? "" : "s"} into the itinerary`,
    file: { blobKey, name: file.name, mime: "application/pdf", bytes: file.size },
    visibility: "shared",
    createdAt: Date.now(),
    createdBy: user.id,
  });
}

/** A trip made a second ago has to be on the server before the AI can read for it */
async function reachedServer(ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end && !(await repo().allSaved(2000))) await new Promise((r) => setTimeout(r, 500));
}

const running = new Set<string>();

/** Trips whose finished ticket is on the screen and says itself what became of the itinerary */
const saidThere = new Set<string>();
export function sayHere(tripId: string): () => void {
  saidThere.add(tripId);
  return () => void saidThere.delete(tripId);
}

/** Whether "read it at once" can do more than wait: the AI is set up and there is internet. */
export const canReadNow = (): boolean => aiConfigured() && navigator.onLine;

/**
 * Reads the waiting itinerary into its trip, with the trip's own AI reads (25 a day). It goes on when the page that
 * started it is left. The stops go on the trip as it is when the reading is done, so what the agency added
 * meanwhile stays. When it can't be read it goes on waiting, with the reason.
 */
export async function readWaiting(tripId: string, user: AppUser): Promise<void> {
  const p = waitingPlan(tripId, user.id);
  if (!p || running.has(tripId)) return;
  running.add(tripId);
  patchWaitingPlan(tripId, { reading: true, problem: undefined });
  try {
    const src = await sourceFor(p);
    if (!src) throw new Error("The file is not on this phone any more.");
    await reachedServer(12_000);
    const made = await tripNow(tripId);
    if (!made) throw new Error("The trip could not be opened.");
    const got = await readPlan(src, { signal: new AbortController().signal, onDetail: () => undefined, trip: made });
    // The phone's own reader stood in for the AI: that is for the agency to look at first, in the trip's import
    if (got.aiProblem) throw new Error(got.aiProblem);
    const trip = await tripNow(tripId);
    // Deleted, or thrown away, while it was being read
    if (!trip || !waitingPlan(tripId, user.id)) return;
    const r = addPlan(trip, got.draft, stopsOf(got.draft));
    const { language } = got.draft;
    await repo().updateTrip(tripId, { days: r.days, ...(language && !trip.planLanguage ? { planLanguage: language } : {}) }, trip);
    if (src.kind === "pdf") await keepPdf(trip, user, src.file, r.added).catch(() => toastError("The PDF could not be kept in the trip's Vault. Add it there again."));
    drop(tripId);
    if (!saidThere.has(tripId)) toast(`${r.added} stop${r.added === 1 ? "" : "s"} added to ${trip.name}. Check them in the plan`, { label: "See the plan", run: () => navigate({ name: "trip", tripId, tab: "itinerary" }) });
  } catch (e) {
    patchWaitingPlan(tripId, { problem: (e as Error).message || "Orbit couldn't read it." });
  } finally {
    running.delete(tripId);
    patchWaitingPlan(tripId, { reading: false });
  }
}

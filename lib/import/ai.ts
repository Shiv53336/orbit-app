import { getFunctions, httpsCallable } from "firebase/functions";
import { auth } from "../auth";
import { FUNCTIONS_REGION } from "../cloud";
import { toISODate } from "../dates";
import { firebaseApp, firebaseAuth } from "../firebase";
import { AiError, aiErrorFrom } from "./aiErrors";
import { normalizeDraft, type ImportDraft } from "./draft";

export { AiError } from "./aiErrors";

/**
 * Reads an itinerary with Gemini through the importItinerary Cloud Function
 * (functions/src/index.ts, region asia-south1). The Gemini key stays on the
 * server; the call carries the user's Google sign-in. Not signed in with Google,
 * or the function isn't deployed: AI reading is off and the offline reader is used.
 */
/** The server said AI reading is unavailable: stop asking for this session. */
let serverOff = false;

export function aiConfigured(): boolean {
  if (serverOff) return false;
  const a = auth();
  return a.provider === "google" && !!a.current();
}

function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}

export async function aiExtract(input: { text?: string; images?: string[] }, ctx: { startDate?: string; tripName?: string; tripId?: string }, signal?: AbortSignal): Promise<ImportDraft> {
  if (!aiConfigured()) throw new AiError("AI reading isn't set up", "off");
  const fbAuth = firebaseAuth();
  await abortable(fbAuth.authStateReady(), signal);
  if (!fbAuth.currentUser) throw new AiError("Sign in again to use AI reading", "off");

  const call = httpsCallable<object, { draft?: unknown; model?: string }>(getFunctions(firebaseApp(), FUNCTIONS_REGION), "importItinerary", { timeout: 160_000 });
  let data: { draft?: unknown };
  try {
    ({ data } = await abortable(call({ ...input, ...ctx, today: toISODate(new Date()) }), signal));
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    const err = aiErrorFrom(e, typeof navigator === "undefined" || navigator.onLine);
    if (err.sticky) serverOff = true;
    throw err;
  }
  if (!data?.draft) throw new AiError("The AI couldn't read this file", "failed");
  return normalizeDraft(data.draft);
}

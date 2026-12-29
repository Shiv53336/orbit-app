import { FieldValue } from "firebase-admin/firestore";
import { HttpsError, onCall, type FunctionsErrorCode } from "firebase-functions/https";
import { defineSecret } from "firebase-functions/params";
import { hasStops } from "../../lib/import/draft";
import { validateInput } from "../../lib/import/gemini";
import { istDay, rateLimited, runImport, takeSlot, type ImportErrorCode, type UsageDoc } from "../../lib/import/server";
import { adviceRateLimited, runLateAdvice } from "../../lib/late/advice";
import { aiCaps, capsFromEnv } from "./aiCaps";
import { BillingError, billingOps } from "./billingOps";
import { db as firestore } from "./db";
import { playApi } from "./play";

export { deleteAccount } from "./account";
export { billing, playNotifications } from "./billing";
export { photoExpiry } from "./expiry";
export { invite } from "./invites";
export { notify } from "./notify";
export { countPhotos, tripDeleted } from "./photos";
export { share, shareSync } from "./share";

/**
 * Orbit's server side, on Cloud Functions for Firebase (project orbit-7ae96).
 * Bundled by `npm run build:functions` (esbuild) into functions/lib/index.js,
 * which `firebase deploy --only functions` uploads. See functions/README.md.
 */

/** Stored in Google Cloud Secret Manager; never in the app or the repo. */
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

/** AI imports per user per day (India time). Override in functions/.env. */
const DAILY_LIMIT = Math.max(1, Number(process.env.IMPORT_DAILY_LIMIT) || 25);

/** App versions from before paid plans send no trip with an import. They keep working, with a small daily cap. */
const NO_TRIP_DAILY_LIMIT = 3;

const STATUS: Record<ImportErrorCode, FunctionsErrorCode> = {
  not_configured: "failed-precondition",
  paused: "unavailable",
  busy: "resource-exhausted",
  bad_input: "invalid-argument",
  timeout: "deadline-exceeded",
  failed: "unknown",
};

/** Ceilings on what the AI calls can cost in a day (aiCaps.ts). Override in functions/.env. */
const caps = aiCaps(firestore, capsFromEnv(process.env));
const AI_RESTING = "AI is resting for today";

/** Counts one import against today's cap; false when the cap is reached. */
async function takeDailySlot(uid: string, limit: number): Promise<boolean> {
  const db = firestore();
  const ref = db.collection("importUsage").doc(uid);
  const day = istDay(new Date());
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const { allowed, next } = takeSlot(snap.data() as UsageDoc | undefined, day, limit);
    if (allowed) tx.set(ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
    return allowed;
  });
}

/** Runs a paid-plan check; a trip the caller isn't in reads as a refusal. */
async function proCheck(check: () => Promise<boolean>): Promise<boolean> {
  try {
    return await check();
  } catch (e) {
    if (e instanceof BillingError) throw new HttpsError(e.code, e.message);
    throw e;
  }
}

/** Reads an itinerary (text, or JPEG pages) with Gemini and returns a draft plan. */
export const importItinerary = onCall(
  { region: "asia-south1", secrets: [GEMINI_API_KEY], timeoutSeconds: 150, memory: "512MiB", maxInstances: 3 },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in to use AI reading");
    if (rateLimited(uid)) throw new HttpsError("resource-exhausted", "Too many imports — try again in a few minutes", { code: "busy" });
    const tripId = typeof req.data?.tripId === "string" ? req.data.tripId : "";
    // Before anything is counted: a request that can't be read at all uses up none of the day's imports
    const bad = validateInput(req.data);
    if (typeof bad === "string") throw new HttpsError("invalid-argument", bad, { code: "bad_input" });
    // Free trips get a couple of AI imports; after that it's a Pro feature.
    if (tripId && !(await proCheck(() => billingOps(firestore(), playApi).canAiImport(uid, tripId)))) {
      throw new HttpsError("permission-denied", "This trip has used its free AI imports. Unlock it with a Trip Pass or Orbit Pro — the offline reader still works", { code: "pro_required" });
    }
    if (await caps.budgetSpent()) throw new HttpsError("resource-exhausted", `${AI_RESTING} — the offline reader still works`, { code: "busy" });
    const limit = tripId ? DAILY_LIMIT : Math.min(DAILY_LIMIT, NO_TRIP_DAILY_LIMIT);
    if (!(await takeDailySlot(uid, limit))) throw new HttpsError("resource-exhausted", `You've used today's ${limit} AI imports — the offline reader still works`, { code: "busy" });

    const result = await runImport(req.data, { GEMINI_API_KEY: GEMINI_API_KEY.value(), GEMINI_MODEL: process.env.GEMINI_MODEL });
    if (!result.ok) throw new HttpsError(STATUS[result.code], result.error, { code: result.code });
    // Only a plan that was read counts against a free trip: a reply with no stops in it is not one
    if (tripId && hasStops(result.draft)) await billingOps(firestore(), playApi).countAiImport(uid, tripId).catch((e) => console.error("countAiImport", e));
    return { draft: result.draft, model: result.model };
  },
);

/**
 * Running late: suggests up to three fixes (skip, move to another day, shorten) for today's
 * remaining stops. The app shows them; nothing changes until someone taps Apply.
 */
export const lateAdvice = onCall(
  { region: "asia-south1", secrets: [GEMINI_API_KEY], timeoutSeconds: 40, memory: "256MiB", maxInstances: 3 },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in to get AI suggestions");
    if (adviceRateLimited(uid)) throw new HttpsError("resource-exhausted", "Too many requests — try again in a few minutes");
    const tripId = typeof req.data?.tripId === "string" ? req.data.tripId : "";
    if (tripId && !(await proCheck(() => billingOps(firestore(), playApi).tripIsPro(uid, tripId)))) {
      throw new HttpsError("permission-denied", "AI suggestions are part of Orbit Pro", { code: "pro_required" });
    }
    // A cap per person per day, far smaller when no trip is named (nothing says that call is on a paid trip),
    // and the day's ceiling for everyone. The app falls back to Orbit's own suggestions on any refusal.
    if (await caps.adviceSpent(uid, !!tripId)) throw new HttpsError("resource-exhausted", "You've had today's AI suggestions", { code: "busy" });
    if (await caps.budgetSpent()) throw new HttpsError("resource-exhausted", AI_RESTING, { code: "busy" });
    const result = await runLateAdvice(req.data, { GEMINI_API_KEY: GEMINI_API_KEY.value(), GEMINI_MODEL: process.env.GEMINI_MODEL });
    if (!result.ok) throw new HttpsError(result.status === "bad_input" ? "invalid-argument" : result.status === "not_configured" ? "failed-precondition" : "unavailable", result.error);
    return { suggestions: result.suggestions };
  },
);

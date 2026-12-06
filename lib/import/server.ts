import { normalizeDraft, type ImportDraft } from "./draft";
import { DEFAULT_GEMINI_MODEL, buildGeminiRequest, parseModelJson, responseText, validateInput, type ExtractInput } from "./gemini";

/**
 * Reads an itinerary with Gemini. Runs inside the importItinerary Cloud Function
 * (functions/src/index.ts), so the Gemini key never ships inside the app.
 * Server-only: never imported by client code.
 */

export interface ImportEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

/**
 * not_configured: no key, or Google refused it · paused: the Gemini prepay balance is empty ·
 * busy: rate limited · bad_input: the app sent something unreadable · timeout · failed: anything else
 */
export type ImportErrorCode = "not_configured" | "paused" | "busy" | "bad_input" | "timeout" | "failed";

export type ImportResult = { ok: true; draft: ImportDraft; model: string } | { ok: false; code: ImportErrorCode; error: string };

const fail = (code: ImportErrorCode, error: string): ImportResult => ({ ok: false, code, error });

const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 12;
const hits = new Map<string, number[]>();

/** Short-term limit per signed-in user (per function instance). The daily cap is kept in Firestore. */
export function rateLimited(uid: string, now = Date.now()): boolean {
  const recent = (hits.get(uid) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(uid, recent);
    return true;
  }
  recent.push(now);
  hits.set(uid, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

export function resetRateLimit() {
  hits.clear();
}

/** The day the daily cap counts against, in India time ("YYYY-MM-DD"). */
export function istDay(now: Date): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

export interface UsageDoc {
  day?: string;
  count?: number;
}

/** One more import today? Returns the doc to store when allowed. */
export function takeSlot(prev: UsageDoc | undefined, day: string, limit: number): { allowed: boolean; next: { day: string; count: number } } {
  const used = prev?.day === day ? Math.max(0, Number(prev.count) || 0) : 0;
  if (used >= limit) return { allowed: false, next: { day, count: used } };
  return { allowed: true, next: { day, count: used + 1 } };
}

async function callGemini(input: ExtractInput, key: string, model: string, fetchImpl: typeof fetch): Promise<Response> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const send = (body: unknown) =>
    fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(110_000) });
  const body = buildGeminiRequest(input);
  const res = await send(body);
  if (res.status !== 400) return res;
  // Older API surface: same schema under responseMimeType / responseJsonSchema
  const err = await res.clone().text();
  if (!/responseFormat|Unknown name|Invalid JSON payload/i.test(err)) return res;
  const gc = body.generationConfig as Record<string, unknown> & { responseFormat: { text: { schema: unknown } } };
  const { responseFormat, ...rest } = gc;
  return send({ ...body, generationConfig: { ...rest, responseMimeType: "application/json", responseJsonSchema: responseFormat.text.schema } });
}

export async function runImport(body: unknown, env: ImportEnv, fetchImpl: typeof fetch = fetch): Promise<ImportResult> {
  if (!env.GEMINI_API_KEY) return fail("not_configured", "AI reading isn't set up on the server");
  const input = validateInput(body);
  if (typeof input === "string") return fail("bad_input", input);

  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  let res: Response;
  try {
    res = await callGemini(input, env.GEMINI_API_KEY, model, fetchImpl);
  } catch (e) {
    const timeout = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
    return timeout ? fail("timeout", "The AI took too long — try a shorter file") : fail("failed", "Couldn't reach the AI");
  }
  if (res.status === 429) return fail("busy", "The AI is busy — try again in a minute");
  if (res.status === 402) {
    console.error("[import] Gemini 402: prepay balance is empty");
    return fail("paused", "AI reading is paused for now");
  }
  if (res.status === 401 || res.status === 403) {
    console.error(`[import] Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return fail("not_configured", "AI reading isn't set up on the server");
  }
  if (!res.ok) {
    console.error(`[import] Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return fail("failed", "The AI couldn't read this file");
  }
  try {
    const draft = normalizeDraft(parseModelJson(responseText(await res.json())));
    return { ok: true, draft, model };
  } catch (e) {
    console.error(`[import] bad model reply: ${(e as Error).message}`);
    return fail("failed", "The AI reply couldn't be read — try again");
  }
}

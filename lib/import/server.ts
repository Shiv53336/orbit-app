import { normalizeDraft } from "./draft";
import { DEFAULT_GEMINI_MODEL, buildGeminiRequest, parseModelJson, responseText, validateInput, type ExtractInput } from "./gemini";

/**
 * POST /api/import — reads an itinerary with Gemini. Runs on the server (Vercel)
 * so the Gemini API key never ships inside the app. Server-only: imported by
 * app/api/import/route.server.ts, never by client code.
 *
 * Env: GEMINI_API_KEY (required), GEMINI_MODEL, IMPORT_APP_KEY (optional shared
 * header the app sends), IMPORT_ALLOWED_ORIGINS (extra comma-separated origins).
 */

export interface ImportEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  IMPORT_APP_KEY?: string;
  IMPORT_ALLOWED_ORIGINS?: string;
}

/** The Android app (Capacitor) and local dev; same-origin web requests are always fine. */
const APP_ORIGINS = ["https://localhost", "http://localhost", "capacitor://localhost"];

const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 12;
const hits = new Map<string, number[]>();

/** Best-effort per-IP limit (per server instance). The hard cap is the key's quota in Google Cloud. */
export function rateLimited(ip: string, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

export function resetRateLimit() {
  hits.clear();
}

function allowedOrigin(req: Request, env: ImportEnv): string | null {
  const origin = req.headers.get("origin");
  if (!origin) return null;
  const extra = (env.IMPORT_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (APP_ORIGINS.includes(origin) || extra.includes(origin)) return origin;
  try {
    if (new URL(origin).host === new URL(req.url).host) return origin;
  } catch {
    /* fall through */
  }
  return null;
}

function cors(origin: string | null): Record<string, string> {
  return origin
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "content-type, x-orbit-client",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : {};
}

function json(status: number, body: unknown, origin: string | null): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...cors(origin) } });
}

export function handleOptions(req: Request, env: ImportEnv): Response {
  const origin = allowedOrigin(req, env);
  return new Response(null, { status: origin ? 204 : 403, headers: cors(origin) });
}

async function callGemini(input: ExtractInput, key: string, model: string, fetchImpl: typeof fetch): Promise<Response> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const send = (body: unknown) =>
    fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(50_000) });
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

export async function handleImport(req: Request, env: ImportEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const origin = allowedOrigin(req, env);
  if (req.headers.get("origin") && !origin) return json(403, { error: "Origin not allowed" }, null);
  if (!env.GEMINI_API_KEY) return json(503, { error: "AI reading isn't set up on the server", code: "not_configured" }, origin);
  if (env.IMPORT_APP_KEY && req.headers.get("x-orbit-client") !== env.IMPORT_APP_KEY) return json(401, { error: "Unknown client" }, origin);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  if (rateLimited(ip)) return json(429, { error: "Too many imports — try again in a few minutes", code: "rate_limited" }, origin);
  if (Number(req.headers.get("content-length") ?? 0) > 4_200_000) return json(413, { error: "That file is too big to send" }, origin);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Send JSON" }, origin);
  }
  const input = validateInput(body);
  if (typeof input === "string") return json(400, { error: input }, origin);

  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  let res: Response;
  try {
    res = await callGemini(input, env.GEMINI_API_KEY, model, fetchImpl);
  } catch (e) {
    const timeout = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
    return json(504, { error: timeout ? "The AI took too long — try a shorter file" : "Couldn't reach the AI" }, origin);
  }
  if (res.status === 429) return json(429, { error: "The AI is busy — try again in a minute", code: "rate_limited" }, origin);
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    console.error(`[import] Gemini ${res.status}: ${detail}`);
    return json(502, { error: "The AI couldn't read this file" }, origin);
  }
  try {
    const draft = normalizeDraft(parseModelJson(responseText(await res.json())));
    return json(200, { draft, model }, origin);
  } catch (e) {
    console.error(`[import] bad model reply: ${(e as Error).message}`);
    return json(502, { error: "The AI reply couldn't be read — try again" }, origin);
  }
}

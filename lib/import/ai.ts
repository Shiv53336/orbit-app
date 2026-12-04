import { toISODate } from "../dates";
import { normalizeDraft, type ImportDraft } from "./draft";

/**
 * Calls the server's Gemini route. The web build (Vercel) uses its own /api/import;
 * the Android APK has no server, so its build gets the deployed URL in
 * NEXT_PUBLIC_IMPORT_API. Neither: AI reading is off and the offline reader is used.
 */
const ENDPOINT = process.env.NEXT_PUBLIC_IMPORT_API || (process.env.NEXT_PUBLIC_STATIC_EXPORT === "1" ? "" : "/api/import");
const CLIENT_KEY = process.env.NEXT_PUBLIC_IMPORT_KEY || "";

/** Server said it has no Gemini key: stop asking for this session. */
let serverOff = false;

export function aiConfigured(): boolean {
  return !!ENDPOINT && !serverOff;
}

export class AiError extends Error {
  constructor(
    message: string,
    /** off: no AI on this build/server; busy: rate limited; failed: anything else */
    readonly code: "off" | "busy" | "failed" | "network",
  ) {
    super(message);
  }
}

export async function aiExtract(input: { text?: string; images?: string[] }, ctx: { startDate?: string; tripName?: string }, signal?: AbortSignal): Promise<ImportDraft> {
  if (!aiConfigured()) throw new AiError("AI reading isn't set up", "off");
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", ...(CLIENT_KEY ? { "x-orbit-client": CLIENT_KEY } : {}) },
      body: JSON.stringify({ ...input, ...ctx, today: toISODate(new Date()) }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new AiError("Couldn't reach the AI — check your connection", "network");
  }
  const body = (await res.json().catch(() => ({}))) as { draft?: unknown; error?: string; code?: string };
  if (res.status === 503 && body.code === "not_configured") {
    serverOff = true;
    throw new AiError("AI reading isn't set up on the server yet", "off");
  }
  if (res.status === 404) {
    serverOff = true;
    throw new AiError("AI reading isn't available on this build", "off");
  }
  if (res.status === 429) throw new AiError(body.error || "The AI is busy — try again in a minute", "busy");
  if (!res.ok || !body.draft) throw new AiError(body.error || "The AI couldn't read this file", "failed");
  return normalizeDraft(body.draft);
}

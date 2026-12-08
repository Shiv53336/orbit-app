import { parseModelJson, responseText, DEFAULT_GEMINI_MODEL } from "../import/gemini";
import type { LateSuggestion } from "../cutoff";

/**
 * Running late, with AI: the group's remaining stops for today go to Gemini (through the
 * lateAdvice Cloud Function; the key never leaves the server) and come back as at most three
 * concrete fixes the app can apply: skip a stop, move it to another day, or shorten it.
 * Shared by the function and the tests. Nothing is applied without the person tapping Apply.
 */

export interface LateStopIn {
  id: string;
  /** "HH:mm" */
  time: string;
  place: string;
  closesAt?: string | null;
  done?: boolean;
}

export interface LateAdviceInput {
  day: number;
  /** minutes the group is behind */
  delay: number;
  stops: LateStopIn[];
  /** the next day's number and its first stop time, when there is a next day */
  nextDay?: number | null;
  nextDayStart?: string | null;
  stay?: string;
}

export const MAX_STOPS = 30;

const HHMM = /^\d{2}:\d{2}$/;

/** Checks a request body from the app; returns the input or an error message. */
export function validateLateInput(body: unknown): LateAdviceInput | string {
  if (!body || typeof body !== "object") return "Send JSON";
  const b = body as Record<string, unknown>;
  const delay = Number(b.delay);
  const day = Number(b.day);
  if (!Number.isFinite(delay) || delay < 1 || delay > 12 * 60) return "delay must be 1–720 minutes";
  if (!Number.isInteger(day) || day < 1 || day > 60) return "day must be a trip day";
  if (!Array.isArray(b.stops) || !b.stops.length || b.stops.length > MAX_STOPS) return `1–${MAX_STOPS} stops`;
  const stops: LateStopIn[] = [];
  for (const raw of b.stops as unknown[]) {
    const s = raw as Record<string, unknown>;
    if (typeof s?.id !== "string" || typeof s.time !== "string" || !HHMM.test(s.time) || typeof s.place !== "string") return "Each stop needs id, time and place";
    stops.push({
      id: s.id.slice(0, 40),
      time: s.time,
      place: s.place.slice(0, 90),
      closesAt: typeof s.closesAt === "string" && HHMM.test(s.closesAt) ? s.closesAt : null,
      done: s.done === true,
    });
  }
  const nextDay = Number.isInteger(b.nextDay) && (b.nextDay as number) > day ? (b.nextDay as number) : null;
  return {
    day,
    delay: Math.round(delay),
    stops,
    nextDay,
    nextDayStart: typeof b.nextDayStart === "string" && HHMM.test(b.nextDayStart) ? b.nextDayStart : null,
    stay: typeof b.stay === "string" ? b.stay.slice(0, 80) : undefined,
  };
}

export const ADVICE_SCHEMA = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["skip", "move", "shorten"] },
          stopId: { type: "string", description: "id of one of the stops that are not done" },
          toDay: { type: ["integer", "null"], description: "for move: the day to move it to, else null" },
          minutes: { type: "integer", description: "minutes this wins back for the stops after it (shorten: 15–90)" },
          title: { type: "string", description: "Short imperative, at most 60 characters, e.g. 'Move Kapila Theertham to Day 3'" },
          why: { type: "string", description: "One sentence, at most 120 characters, with the closing time it protects" },
        },
        required: ["kind", "stopId", "toDay", "minutes", "title", "why"],
      },
    },
  },
  required: ["suggestions"],
};

export function buildLatePrompt(input: LateAdviceInput): string {
  const lines = input.stops.map((s) => `- id ${s.id} · ${s.time} · ${s.place}${s.closesAt ? ` · closes ${s.closesAt}` : ""}${s.done ? " · done" : ""}`);
  return [
    "A travel group using a trip-planning app is running late on today's plan. Suggest at most three changes that protect the stops with closing times.",
    `Today is Day ${input.day}. The group is ${input.delay} minutes behind; every stop that is not done would start that much later.`,
    input.stay ? `They sleep at ${input.stay} tonight.` : "",
    input.nextDay ? `Day ${input.nextDay} exists${input.nextDayStart ? ` and starts at ${input.nextDayStart}` : ""}; a stop may be moved there.` : "There is no next day; do not suggest moves.",
    "Today's stops (24-hour times):",
    ...lines,
    "Rules:",
    "- Only use stops that are not done. stopId must be copied exactly from the list.",
    "- skip: drop a stop today (a meal, viewpoint or halt, never the night's check-in). move: put a stop with a closing time it would miss on the next day. shorten: spend 15–90 minutes less at a stop.",
    "- minutes: realistic time the change wins back for the stops after it.",
    "- Prefer changes that keep places with closing times today when that still works; suggest nothing if every closing time already works.",
    "- Write title and why in plain English for the group, without emoji.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildLateRequest(input: LateAdviceInput): Record<string, unknown> {
  return {
    contents: [{ role: "user", parts: [{ text: buildLatePrompt(input) }] }],
    generationConfig: { maxOutputTokens: 1024, responseFormat: { text: { mimeType: "application/json", schema: ADVICE_SCHEMA } } },
  };
}

/** Keeps only suggestions the app can apply to these stops; at most three. */
export function normalizeAdvice(raw: unknown, input: Pick<LateAdviceInput, "stops" | "nextDay">): LateSuggestion[] {
  const list = (raw as { suggestions?: unknown[] })?.suggestions;
  if (!Array.isArray(list)) return [];
  const open = new Map(input.stops.filter((s) => !s.done).map((s) => [s.id, s]));
  const out: LateSuggestion[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    const x = r as Record<string, unknown>;
    const stopId = typeof x.stopId === "string" ? x.stopId : "";
    if (!open.has(stopId) || seen.has(stopId)) continue;
    const minutes = Math.round(Number(x.minutes));
    const title = typeof x.title === "string" ? x.title.trim().slice(0, 70) : "";
    const why = typeof x.why === "string" ? x.why.trim().slice(0, 140) : "";
    if (!title) continue;
    const mins = Number.isFinite(minutes) ? Math.max(0, Math.min(180, minutes)) : 30;
    if (x.kind === "skip") out.push({ id: `ai-skip-${stopId}`, kind: "skip", stopId, minutes: mins, title, why });
    else if (x.kind === "shorten") out.push({ id: `ai-shorten-${stopId}`, kind: "shorten", stopId, minutes: Math.max(15, Math.min(90, mins)), title, why });
    else if (x.kind === "move" && input.nextDay && Number(x.toDay) === input.nextDay) out.push({ id: `ai-move-${stopId}`, kind: "move", stopId, toDay: input.nextDay, minutes: mins, title, why });
    else continue;
    seen.add(stopId);
    if (out.length === 3) break;
  }
  return out;
}

/** Short-term limit per signed-in user, per function instance: 8 a 10 minutes. */
const recent = new Map<string, number[]>();
export function adviceRateLimited(uid: string, now = Date.now()): boolean {
  const list = (recent.get(uid) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 8) {
    recent.set(uid, list);
    return true;
  }
  list.push(now);
  recent.set(uid, list);
  return false;
}

export type AdviceResult = { ok: true; suggestions: LateSuggestion[] } | { ok: false; status: "bad_input" | "not_configured" | "failed"; error: string };

/** Server side: validate, ask Gemini, keep only what can be applied. */
export async function runLateAdvice(body: unknown, env: { GEMINI_API_KEY?: string; GEMINI_MODEL?: string }, fetchImpl: typeof fetch = fetch): Promise<AdviceResult> {
  const input = validateLateInput(body);
  if (typeof input === "string") return { ok: false, status: "bad_input", error: input };
  if (!env.GEMINI_API_KEY) return { ok: false, status: "not_configured", error: "AI isn't set up on the server" };
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  try {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify(buildLateRequest(input)),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return { ok: false, status: "failed", error: `The AI answered ${res.status}` };
    return { ok: true, suggestions: normalizeAdvice(parseModelJson(responseText(await res.json())), input) };
  } catch (e) {
    return { ok: false, status: "failed", error: (e as Error).message || "The AI didn't answer" };
  }
}

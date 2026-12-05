import { TRANSPORT_MODES } from "./draft";

/**
 * The Gemini side of the import: prompt, response schema and request body.
 * Shared by the importItinerary Cloud Function (functions/) and the tests. No secrets here —
 * the API key only ever lives in the server's environment.
 */

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export interface ExtractInput {
  /** Text pulled from a PDF, or a pasted WhatsApp plan */
  text?: string;
  /** JPEG pages (base64, no data: prefix) for scanned PDFs and screenshots */
  images?: string[];
  /** Trip's Day 1 "YYYY-MM-DD", for years the document leaves out */
  startDate?: string;
  tripName?: string;
  /** Today "YYYY-MM-DD" on the phone */
  today?: string;
}

export const MAX_TEXT = 60_000;
export const MAX_IMAGES = 8;
export const MAX_IMAGE_B64 = 700_000;

const stopSchema = {
  type: "object",
  properties: {
    time: { type: "string", description: "24-hour HH:mm" },
    estimated: { type: "boolean", description: "true when the document gives no clock time and you estimated it" },
    place: { type: "string", description: "Short name a traveller would use, at most 60 characters" },
    note: { type: "string", description: "Useful detail only (booking ref, gate, pickup point, dress code), at most 100 characters, or empty" },
    mode: { type: "string", enum: [...TRANSPORT_MODES] },
    mapQuery: { type: "string", description: "Search text that finds where the group is at that time on a map, with town and state" },
  },
  required: ["time", "estimated", "place", "note", "mode", "mapQuery"],
};

export const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Trip name from the document, or empty" },
    days: {
      type: "array",
      items: {
        type: "object",
        properties: {
          day: { type: "integer", description: "Day number in the trip, 1 for the first day" },
          date: { type: ["string", "null"], format: "date", description: "YYYY-MM-DD, or null when the document gives no date" },
          title: { type: "string", description: "The day's route, e.g. 'Varanasi → Ayodhya', at most 50 characters, or empty" },
          stay: { type: "string", description: "Hotel or town where the group sleeps that night, or empty" },
          stops: { type: "array", items: stopSchema },
        },
        required: ["day", "date", "title", "stay", "stops"],
      },
    },
  },
  required: ["title", "days"],
};

export function buildPrompt(input: ExtractInput): string {
  const ref = input.startDate || input.today || "";
  return [
    "You turn travel itineraries (travel-agent PDFs, booking confirmations, WhatsApp plans, screenshots) into a day-by-day schedule for a group-trip app.",
    input.tripName ? `The group's trip is called "${input.tripName}".` : "",
    "Rules:",
    "- One entry per trip day, in order. Use the document's own day numbers when it has them.",
    `- date: the day's date as YYYY-MM-DD when the document gives one${ref ? `; if the year is missing, pick the year that puts the trip on or after ${ref}` : ""}. Otherwise null.`,
    "- stops: every visit, activity, meal stop, check-in and travel leg, in time order. time is 24-hour HH:mm. When the document gives no time (or only 'morning'/'evening'), estimate a sensible time and set estimated to true.",
    "- place: short, e.g. 'Kashi Vishwanath Darshan' or 'IndiGo 6E-412 Pune → Varanasi'. Keep flight/train numbers and coach/seat info in place or note.",
    "- mode: flight, train, bus, cab or boat for a travel leg; stop for everything else.",
    "- mapQuery: where the group physically is at that time, with town and state (for a flight, the departure airport).",
    "- stay: where the group sleeps that night (hotel name, or the town).",
    "- Skip prices, inclusions/exclusions, payment, cancellation and terms, contact details and marketing text.",
    "- Never invent stops that aren't in the document. If it isn't an itinerary, return no days.",
    input.images?.length ? "The document's pages are attached as images." : "",
    input.text ? `Document text:\n"""\n${input.text.slice(0, MAX_TEXT)}\n"""` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildGeminiRequest(input: ExtractInput): Record<string, unknown> {
  const parts: Record<string, unknown>[] = [{ text: buildPrompt(input) }];
  for (const data of (input.images ?? []).slice(0, MAX_IMAGES)) parts.push({ inlineData: { mimeType: "image/jpeg", data } });
  return {
    contents: [{ role: "user", parts }],
    generationConfig: {
      maxOutputTokens: 8192,
      responseFormat: { text: { mimeType: "application/json", schema: DRAFT_SCHEMA } },
    },
  };
}

/** The model's JSON (tolerates ```json fences and text around the object). */
export function parseModelJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("The AI reply wasn't JSON");
  }
}

/** Text of the first candidate in a generateContent response. */
export function responseText(data: unknown): string {
  const c = (data as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] })?.candidates?.[0];
  return (c?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
}

/** Checks a request body from the app; returns the input or an error message. */
export function validateInput(body: unknown): ExtractInput | string {
  if (!body || typeof body !== "object") return "Send JSON";
  const b = body as Record<string, unknown>;
  const text = typeof b.text === "string" ? b.text.trim() : "";
  const images = Array.isArray(b.images) ? b.images : [];
  if (text.length > MAX_TEXT) return "Text is too long";
  if (images.length > MAX_IMAGES) return `At most ${MAX_IMAGES} pages`;
  if (images.some((i) => typeof i !== "string" || i.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(i))) return "Pages must be base64 JPEGs under 500 KB";
  if (!text && !images.length) return "Nothing to read";
  const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  return {
    text: text || undefined,
    images: images.length ? (images as string[]) : undefined,
    startDate: date(b.startDate),
    today: date(b.today),
    tripName: typeof b.tripName === "string" ? b.tripName.slice(0, 80) : undefined,
  };
}

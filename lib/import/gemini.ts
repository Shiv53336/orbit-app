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
  /** JPEG pages (base64, no data: prefix): scanned PDFs, screenshots, and Indian-script PDFs whose text layer is unreliable */
  images?: string[];
  /** Trip's Day 1 "YYYY-MM-DD", for years the document leaves out */
  startDate?: string;
  tripName?: string;
  /** Today "YYYY-MM-DD" on the phone */
  today?: string;
}

export const MAX_TEXT = 60_000;
/** Longer text than MAX_TEXT is read up to there (the prompt cuts it); past this it is refused as not a plan at all. */
export const MAX_TEXT_SENT = 400_000;
export const MAX_IMAGES = 12;
export const MAX_IMAGE_B64 = 700_000;
/** All pages together, under the 10 MB callable request limit */
export const MAX_IMAGES_TOTAL_B64 = 8_000_000;
/** Plans in other languages come back twice (original + English), so leave room */
export const MAX_OUTPUT_TOKENS = 32_768;

const stopSchema = {
  type: "object",
  properties: {
    time: { type: "string", description: "24-hour HH:mm" },
    estimated: { type: "boolean", description: "true when the document gives no clock time and you estimated it" },
    place: { type: "string", description: "Short name a traveller would use, at most 60 characters, in the document's language and spelling" },
    note: { type: "string", description: "Useful detail only (booking ref, gate, pickup point, dress code), at most 100 characters, or empty" },
    mode: { type: "string", enum: [...TRANSPORT_MODES] },
    mapQuery: { type: "string", description: "In English: search text that finds where the group is at that time on a map, with town and state" },
    placeEn: { type: "string", description: "place in English, or empty when the document is in English" },
    noteEn: { type: "string", description: "note in English, or empty when the document is in English" },
  },
  required: ["time", "estimated", "place", "note", "mode", "mapQuery", "placeEn", "noteEn"],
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
          titleEn: { type: "string", description: "title in English, or empty when the document is in English" },
          stayEn: { type: "string", description: "stay in English, or empty when the document is in English" },
          stops: { type: "array", items: stopSchema },
        },
        required: ["day", "date", "title", "stay", "titleEn", "stayEn", "stops"],
      },
    },
    language: { type: "string", description: "The document's main language, in English, e.g. 'English', 'Marathi', 'Hindi'" },
  },
  required: ["title", "language", "days"],
};

export function buildPrompt(input: ExtractInput): string {
  // A plan that gives no year is put nearest to the trip's start (or today). "On or after" sent it a year out
  // whenever its first day fell just before that date: an import from Home starts its trip a week from today
  // as a stand-in, so a plan for the coming days landed next year.
  const ref = input.startDate || input.today || "";
  return [
    "You turn travel itineraries (travel-agent PDFs, booking confirmations, WhatsApp plans, screenshots) into a day-by-day schedule for a group-trip app.",
    input.tripName ? `The group's trip is called "${input.tripName}".` : "",
    "Rules:",
    "- One entry per trip day, in order. Use the document's own day numbers when it has them.",
    `- date: the day's date as YYYY-MM-DD when the document gives one${ref ? `; if the year is missing, pick the year that puts the trip's first day nearest to ${ref}` : ""}. Otherwise null.`,
    "- stops: every visit, activity, meal stop, check-in and travel leg, in time order. time is 24-hour HH:mm. When the document gives no time (or only 'morning'/'evening'), estimate a sensible time and set estimated to true.",
    "- place: short, e.g. 'Kashi Vishwanath Darshan' or 'IndiGo 6E-412 Pune → Varanasi'. Keep flight/train numbers and coach/seat info in place or note.",
    "- Write place, note, title and stay in the document's own language and script, spelled exactly as printed. When page images are attached, copy names from the pages: the extracted text of Indian-script PDFs often drops vowel signs and splits words.",
    "- Times are clock times only. Durations such as '4 hr 50 min', '4h 50m' or '४ ता. ५० मि.' are not times.",
    "- Take stops from each day's timed schedule. Distance or driving-time tables, route overviews, maps, day lists, booking lists, packing lists and 'if you leave late' alternatives are not stops.",
    "- mode: flight, train, bus or boat for a travel leg; car when the group drives its own car (a self-drive road trip); cab for a hired taxi or driver; stop for everything else.",
    "- mapQuery: always in English, even when the document isn't: where the group physically is at that time, as the place's usual English name with town and state, e.g. 'Srikalahasti Temple, Srikalahasti, Andhra Pradesh' (for a flight, train or boat leg, the place it leaves from: the departure airport, station or jetty).",
    "- stay: where the group sleeps that night (hotel name, or the town).",
    "- title: the day's route only, no prices or ticket details.",
    "- When the document isn't in English, also fill placeEn, noteEn, titleEn and stayEn with English versions, using the usual English spellings of places (Srisailam, Tirumala, Kanyakumari). When it is in English, leave them empty.",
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
      maxOutputTokens: MAX_OUTPUT_TOKENS,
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
  const whole = typeof b.text === "string" ? b.text.trim() : "";
  const images = Array.isArray(b.images) ? b.images : [];
  if (whole.length > MAX_TEXT_SENT) return "Text is too long";
  // A long plan is read as far as the AI takes it, not turned away: its first 60,000 characters hold the days
  const text = whole.slice(0, MAX_TEXT);
  if (images.length > MAX_IMAGES) return `At most ${MAX_IMAGES} pages`;
  if (images.some((i) => typeof i !== "string" || i.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(i))) return "Pages must be base64 JPEGs under 500 KB";
  if ((images as string[]).reduce((n, i) => n + i.length, 0) > MAX_IMAGES_TOTAL_B64) return "The pages are too large together";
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

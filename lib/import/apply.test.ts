import { afterEach, describe, expect, it, vi } from "vitest";
import type { Day } from "../types";
import { applyImport, legEnds, planEndDate, planImport, type PickedStop } from "./apply";
import { hasStops, normalizeDraft, type ImportDraft } from "./draft";
import { MAX_TEXT_SENT, buildGeminiRequest, buildPrompt, parseModelJson, responseText, validateInput } from "./gemini";
import { pageLines } from "./layout";
import { simplerName } from "./pins";
import { AiError, aiErrorFrom, plainProblem } from "./aiErrors";
import { istDay, rateLimited, resetRateLimit, runImport, takeSlot } from "./server";

const emptyDays = (n: number): Day[] => Array.from({ length: n }, () => ({ title: "", stops: [] }));

const draft = (dates: (string | null)[], startDay = 1): ImportDraft => ({
  title: "",
  days: dates.map((date, i) => ({
    day: startDay + i,
    date,
    title: `T${i + 1}`,
    stay: i === 0 ? "Assi Ghat" : "",
    stops: [{ time: "10:00", estimated: false, place: `Place ${i + 1}`, note: "", mode: i === 0 ? "flight" : "stop", mapQuery: "" }],
  })),
});

const picks = (d: ImportDraft, targets: number[]): PickedStop[] =>
  d.days.flatMap((day, i) => day.stops.map((s) => ({ day: targets[i], time: s.time, place: s.place, note: s.note, mode: s.mode, estimated: i === 1, coords: i === 0 ? { lat: 25.3, lng: 83 } : null })));

describe("planImport", () => {
  it("puts dated days on the matching trip dates", () => {
    const trip = { startDate: "2026-12-16", days: emptyDays(6) };
    const p = planImport(trip, draft(["2026-12-18", "2026-12-19"]));
    expect(p).toMatchObject({ targets: [3, 4], by: "dates", mismatch: false, canMoveStart: false, extraDays: 0 });
  });

  it("adds days when the PDF runs past the trip's end", () => {
    const trip = { startDate: "2026-12-16", days: emptyDays(3) };
    const p = planImport(trip, draft(["2026-12-18", "2026-12-19", "2026-12-20"]));
    expect(p.targets).toEqual([3, 4, 5]);
    expect(p.extraDays).toBe(2);
    expect(planEndDate(trip, p)).toBe("2026-12-20");
  });

  it("offers an empty trip the PDF's dates, otherwise matches by day number", () => {
    const empty = { startDate: "2027-01-05", days: emptyDays(4) };
    const d = draft(["2026-12-18", "2026-12-19"]);
    const asIs = planImport(empty, d);
    expect(asIs).toMatchObject({ by: "numbers", mismatch: true, canMoveStart: true, targets: [1, 2], startDate: "2027-01-05" });
    expect(planImport(empty, d, true)).toMatchObject({ by: "dates", mismatch: false, canMoveStart: true, targets: [1, 2], startDate: "2026-12-18" });
    const busy = { startDate: "2027-01-05", days: [{ title: "", stops: [{ id: "s", time: "09:00", place: "x", note: "" }] }, ...emptyDays(3)] };
    expect(planImport(busy, d, true)).toMatchObject({ canMoveStart: false, startDate: "2027-01-05", by: "numbers" });
  });

  it("lets a long plan (a 40-day Hajj package) keep its days, up to 60", () => {
    const long = normalizeDraft({ days: Array.from({ length: 70 }, (_, i) => ({ day: i + 1, title: `Day ${i + 1}`, stops: [{ time: "09:00", place: `Place ${i + 1}` }] })) });
    expect(long.days).toHaveLength(60);
    const p = planImport({ startDate: "2027-05-01", days: emptyDays(40) }, long);
    expect(p.targets[39]).toBe(40);
    expect(p.targets[59]).toBe(60);
    expect(p.extraDays).toBe(20);
    // A day number past the longest trip is held at the last day
    expect(planImport({ startDate: "2027-05-01", days: emptyDays(3) }, draft([null, null], 75)).targets).toEqual([60, 60]);
  });

  it("keeps the PDF's own day numbers when there are no dates", () => {
    const p = planImport({ startDate: "2026-12-16", days: emptyDays(5) }, draft([null, null], 3));
    expect(p).toMatchObject({ targets: [3, 4], by: "numbers", mismatch: false, draftStart: null });
  });
});

describe("a stop imported without a pin", () => {
  it("keeps its map search, so it can be found later; a pinned stop keeps none", () => {
    const d: ImportDraft = { title: "", days: [{ day: 1, date: null, title: "Pune", stay: "", stops: [] }] };
    const trip = { startDate: "2026-12-27", days: emptyDays(1) };
    const pick = (place: string, time: string, extra: Partial<PickedStop> = {}): PickedStop => ({ day: 1, time, place, note: "", mode: "stop", estimated: false, coords: null, ...extra });
    const r = applyImport(trip, d, planImport(trip, d), [
      pick("Shaniwar Wada", "09:00", { mapQuery: "Shaniwar Wada, Pune" }),
      pick("Aga Khan Palace", "11:00", { mapQuery: "Aga Khan Palace, Pune", coords: { lat: 18.55, lng: 73.9 } }),
      pick("Lunch", "13:00"),
    ]);
    expect(r.days[0].stops.map((s) => [s.place, s.pinQuery, !!s.coords])).toEqual([
      ["Shaniwar Wada", "Shaniwar Wada, Pune", false],
      ["Aga Khan Palace", undefined, true],
      ["Lunch", undefined, false],
    ]);
  });
});

describe("importing a plan again", () => {
  const d: ImportDraft = { title: "", days: [{ day: 1, date: null, title: "Jaipur", stay: "", stops: [] }] };
  const pick = (place: string, time: string, extra: Partial<PickedStop> = {}): PickedStop => ({ day: 1, time, place, note: "", mode: "stop", estimated: false, coords: null, ...extra });
  const AMBER = { lat: 26.9855, lng: 75.8513 };
  const first = [pick("Hotel", "08:00"), pick("Amber Fort", "09:30", { coords: AMBER }), pick("Lunch at LMB", "13:00"), pick("Hotel", "21:00")];
  const start = { startDate: "2026-12-27", days: emptyDays(1) };
  const once = applyImport(start, d, planImport(start, d), first);
  const trip = { startDate: "2026-12-27", days: once.days };
  const again = (picks: PickedStop[], days = trip.days) => applyImport({ ...trip, days }, d, planImport({ ...trip, days }, d), picks);

  it("the first import keeps both visits to the hotel", () => {
    expect(once.days[0].stops.map((s) => `${s.time} ${s.place}`)).toEqual(["08:00 Hotel", "09:30 Amber Fort", "13:00 Lunch at LMB", "21:00 Hotel"]);
  });

  it("adds nothing when the same plan comes in a second time", () => {
    const r = again(first);
    expect(r.added).toBe(0);
    expect(r.skipped).toBe(4);
    expect(r.days[0].stops).toHaveLength(4);
  });

  it("a stop whose time the organiser changed is still the same stop", () => {
    const moved = trip.days.map((day) => ({ ...day, stops: day.stops.map((s) => (s.place === "Amber Fort" ? { ...s, time: "10:15" } : s)) }));
    const r = again(first, moved);
    expect(r.added).toBe(0);
    expect(r.days[0].stops.filter((s) => s.place === "Amber Fort")).toHaveLength(1);
  });

  it("so is one the reader words a little differently, by its pin or by its time", () => {
    const r = again([pick("Visit the Amber Fort (morning)", "09:45", { coords: { lat: 26.9857, lng: 75.8515 } }), pick("Lunch — LMB", "13:00")]);
    expect(r.added).toBe(0);
    expect(r.days[0].stops).toHaveLength(4);
  });

  it("a stop that really is new is added, also at a time something else has", () => {
    const r = again([...first, pick("City Palace", "13:00"), pick("Jal Mahal photo stop", "17:00")]);
    expect(r.added).toBe(2);
    expect(r.days[0].stops.map((s) => s.place)).toEqual(expect.arrayContaining(["City Palace", "Jal Mahal photo stop"]));
  });
});

describe("a stop the plan gave no time for", () => {
  it("lands under the stop it followed and says its clock is not from the plan", () => {
    const d: ImportDraft = { title: "", days: [{ day: 1, date: null, title: "Madinah", stay: "", stops: [] }] };
    const trip = { startDate: "2026-12-27", days: emptyDays(1) };
    const stop = (place: string, time: string, extra: Partial<PickedStop> = {}): PickedStop => ({ day: 1, time, place, note: "", mode: "stop", estimated: false, coords: null, ...extra });
    const r = applyImport(trip, d, planImport(trip, d), [
      stop("Check in", "17:00"),
      stop("Briefing and dinner", "17:00", { noTime: true, estimated: true, note: "After Isyak" }),
      stop("Arrive", "15:30", { estimated: true }),
    ]);
    expect(r.days[0].stops.map((s) => [s.place, s.chips?.map((c) => c.text) ?? []])).toEqual([
      ["Arrive", ["⏱️ Time estimated"]],
      ["Check in", []],
      ["Briefing and dinner", ["⏱️ No time in the plan"]],
    ]);
  });
});

describe("applyImport", () => {
  it("adds sorted stops with mode chips, pins, titles and stays — and skips duplicates", () => {
    const trip = {
      startDate: "2026-12-18",
      days: [{ title: "Arrival & Kickoff", stops: [] }, { title: "Kept", stay: "Old", stops: [{ id: "x", time: "12:00", place: "Lunch", note: "" }] }],
    };
    const d = draft(["2026-12-18", "2026-12-19", "2026-12-20"]);
    const plan = planImport(trip, d);
    const r = applyImport(trip, d, plan, picks(d, plan.targets));
    expect(r.added).toBe(3);
    expect(r.days).toHaveLength(3);
    expect(r.days[0].title).toBe("T1");
    expect(r.days[0].stay).toBe("Assi Ghat");
    expect(r.days[1]).toMatchObject({ title: "Kept", stay: "Old" });
    expect(r.days[1].stops.map((s) => s.place)).toEqual(["Place 2", "Lunch"]);
    expect(r.days[0].stops[0]).toMatchObject({ chips: [{ text: "✈️ Flight", tone: "indigo" }], coords: { lat: 25.3, lng: 83 } });
    expect(r.days[1].stops[0].chips).toEqual([{ text: "⏱️ Time estimated", tone: "amber" }]);
    expect(r.firstDay).toBe(1);
    expect(trip.days[1].stops).toHaveLength(1);

    const again = applyImport({ ...trip, days: r.days }, d, planImport({ ...trip, days: r.days }, d), picks(d, plan.targets));
    expect(again).toMatchObject({ added: 0, skipped: 3 });
  });
});

describe("Gemini request", () => {
  it("builds a prompt with the year hint, the text and JSON schema output", () => {
    const body = buildGeminiRequest({ text: "Day 1 …", images: ["QUJD"], startDate: "2026-12-18", tripName: "Kashi" }) as {
      contents: { parts: Record<string, unknown>[] }[];
      generationConfig: { responseFormat: { text: { mimeType: string; schema: { required: string[] } } } };
    };
    const prompt = body.contents[0].parts[0].text as string;
    expect(prompt).toContain("nearest to 2026-12-18");
    expect(prompt).toContain('"Kashi"');
    expect(prompt).toContain("Day 1 …");
    expect(prompt).toContain("attached as images");
    expect(body.contents[0].parts[1]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "QUJD" } });
    expect(body.generationConfig.responseFormat.text.mimeType).toBe("application/json");
    expect(body.generationConfig.responseFormat.text.schema.required).toEqual(["title", "language", "days", "bookings", "carry"]);
    expect(buildPrompt({ text: "x" })).not.toContain("nearest to");
    // Never "on or after": a plan for 2 Jan read on 28 Dec, on a trip that stands in at 4 Jan, belongs to this January
    expect(buildPrompt({ text: "x", startDate: "2027-01-04", today: "2026-12-28" })).not.toContain("on or after");
    // Map searches stay in English for plans in other languages, and durations aren't times
    expect(prompt).toMatch(/mapQuery: always in English/);
    expect(prompt).toContain("४ ता. ५० मि.");
  });

  it("reads the reply text and tolerates code fences", () => {
    const data = { candidates: [{ content: { parts: [{ text: "thinking…", thought: true }, { text: '```json\n{"days":[]}\n```' }] } }] };
    expect(parseModelJson(responseText(data))).toEqual({ days: [] });
    expect(parseModelJson('Sure! {"title":"x"} hope that helps')).toEqual({ title: "x" });
    expect(() => parseModelJson("nope")).toThrow();
  });

  it("validates what the app sends", () => {
    expect(validateInput({})).toBe("Nothing to read");
    expect(validateInput({ images: ["not base64!"] })).toMatch(/base64/);
    expect(validateInput({ text: "x".repeat(MAX_TEXT_SENT + 1) })).toBe("Text is too long");
    expect(validateInput({ text: " plan ", startDate: "bad", today: "2026-12-05" })).toEqual({ text: "plan", images: undefined, startDate: undefined, today: "2026-12-05", tripName: undefined });
  });
});

describe("import function", () => {
  afterEach(() => resetRateLimit());
  const gemini = (reply: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(reply), { status }));
  const ok = { candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "T", days: [{ day: 1, date: null, title: "", stay: "", stops: [{ time: "7:15 AM", estimated: false, place: "Flight", note: "", mode: "flight", mapQuery: "" }] }] }) }] } }] };

  it("is off without a key and rejects bad input", async () => {
    expect(await runImport({ text: "x" }, {})).toMatchObject({ ok: false, code: "not_configured" });
    expect(await runImport({}, { GEMINI_API_KEY: "k" }, gemini(ok))).toMatchObject({ ok: false, code: "bad_input", error: "Nothing to read" });
  });

  it("calls Gemini with the key in a header and returns a cleaned draft", async () => {
    const f = gemini(ok);
    const res = await runImport({ text: "Day 1" }, { GEMINI_API_KEY: "secret", GEMINI_MODEL: "gemini-test" }, f);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.model).toBe("gemini-test");
    expect(res.draft.days[0].stops[0]).toMatchObject({ time: "07:15", mode: "flight", mapQuery: "Flight" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/models/gemini-test:generateContent");
    expect(url).not.toContain("secret");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret");
  });

  it("retries with the older schema fields when the API rejects responseFormat", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response('{"error":{"message":"Invalid JSON payload received. Unknown name \\"responseFormat\\""}}', { status: 400 })).mockResolvedValueOnce(new Response(JSON.stringify(ok)));
    const res = await runImport({ text: "Day 1" }, { GEMINI_API_KEY: "k" }, f);
    expect(res.ok).toBe(true);
    const second = JSON.parse((f.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
    expect(second.generationConfig.responseMimeType).toBe("application/json");
    expect(second.generationConfig.responseJsonSchema.required).toEqual(["title", "language", "days", "bookings", "carry"]);
    expect(second.generationConfig.responseFormat).toBeUndefined();
  });

  it("maps Gemini errors", async () => {
    const run = async (reply: unknown, status: number) => ((await runImport({ text: "x" }, { GEMINI_API_KEY: "k" }, gemini(reply, status))) as { code?: string }).code;
    expect(await run({}, 429)).toBe("busy");
    expect(await run({}, 402)).toBe("paused");
    expect(await run({}, 403)).toBe("not_configured");
    expect(await run({}, 500)).toBe("failed");
    expect(await run({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }, 200)).toBe("failed");
    const timeout = vi.fn(async () => {
      throw Object.assign(new Error("t"), { name: "TimeoutError" });
    });
    expect(await runImport({ text: "x" }, { GEMINI_API_KEY: "k" }, timeout)).toMatchObject({ code: "timeout" });
  });

  it("limits each user, and counts the daily cap in India time", () => {
    const codes = Array.from({ length: 13 }, () => rateLimited("u1", 1_000));
    expect(codes.filter((c) => !c)).toHaveLength(12);
    expect(codes[12]).toBe(true);
    expect(rateLimited("u2", 1_000)).toBe(false);
    expect(rateLimited("u1", 1_000 + 11 * 60_000)).toBe(false);

    expect(istDay(new Date("2026-12-05T18:29:00Z"))).toBe("2026-12-05");
    expect(istDay(new Date("2026-12-05T18:31:00Z"))).toBe("2026-12-06");
    expect(takeSlot(undefined, "2026-12-06", 25)).toEqual({ allowed: true, next: { day: "2026-12-06", count: 1 } });
    expect(takeSlot({ day: "2026-12-05", count: 25 }, "2026-12-06", 25).next.count).toBe(1);
    expect(takeSlot({ day: "2026-12-06", count: 24 }, "2026-12-06", 25)).toEqual({ allowed: true, next: { day: "2026-12-06", count: 25 } });
    expect(takeSlot({ day: "2026-12-06", count: 25 }, "2026-12-06", 25).allowed).toBe(false);
  });

  it("turns callable errors into what the import screen shows", () => {
    const fe = (code: string, message = "", details?: unknown) => Object.assign(new Error(message), { code: `functions/${code}`, details });
    expect(aiErrorFrom(fe("failed-precondition", "x", { code: "not_configured" }))).toMatchObject({ code: "off", sticky: true });
    expect(aiErrorFrom(fe("not-found", "NOT FOUND"))).toMatchObject({ code: "off", sticky: true });
    // The trip was made a moment ago and isn't on the server yet: the AI itself is fine
    expect(aiErrorFrom(fe("not-found", "That trip doesn't exist anymore"))).toMatchObject({ code: "network", sticky: false });
    expect(aiErrorFrom(fe("unavailable", "AI reading is paused for now", { code: "paused" }))).toMatchObject({ code: "off", sticky: true });
    expect(aiErrorFrom(fe("unauthenticated", "Sign in"))).toMatchObject({ code: "off", sticky: false });
    expect(aiErrorFrom(fe("resource-exhausted", "You've used today's 25 AI imports"))).toMatchObject({ code: "busy", message: "You've used today's 25 AI imports" });
    expect(aiErrorFrom(fe("internal", "internal"), false)).toMatchObject({ code: "network" });
    const failed = aiErrorFrom(fe("invalid-argument", "Text is too long"));
    expect(failed).toBeInstanceOf(AiError);
    expect(failed).toMatchObject({ code: "failed", message: "Text is too long" });
    expect(aiErrorFrom(fe("internal", "internal")).message).toBe("The AI couldn't read this file");
  });
  it("are said in plain sentences, without a reader that could not help", () => {
    expect(plainProblem("The AI took too long — try a shorter file")).toBe("The AI took too long. Try a shorter file.");
    expect(plainProblem("You've used today's 3 AI imports — the offline reader still works")).toBe("You've used today's 3 AI imports.");
  });
});

describe("helpers", () => {
  it("rebuilds PDF lines from positioned text", () => {
    const lines = pageLines([
      { str: "Flight", x: 80, y: 700, h: 10, eol: false },
      { str: "07:15 AM", x: 20, y: 701, h: 10, eol: false },
      { str: "Day 1", x: 20, y: 740, h: 12, eol: true },
      { str: " ", x: 0, y: 600, h: 10, eol: false },
    ]);
    expect(lines).toEqual(["Day 1", "07:15 AM\tFlight"]);
  });

  it("simplifies a place for a second map search", () => {
    expect(simplerName("Kashi Vishwanath Darshan (Gate 4)")).toBe("Kashi Vishwanath");
    expect(simplerName("Assi Ghat")).toBe("Assi Ghat");
  });
});

describe("which end of a flight or train the pin is on", () => {
  const PUNE_HOTEL = { lat: 18.5204, lng: 73.8567 };
  const PUNE_AIRPORT = { lat: 18.5793, lng: 73.9089 };
  const VARANASI = { lat: 25.3069, lng: 83.0107 };
  const pick = (time: string, place: string, mode: PickedStop["mode"], coords: PickedStop["coords"], day = 1): PickedStop => ({ day, time, place, note: "", mode, estimated: false, coords });

  it("pinned at the departure airport: the leg runs on from the stop", () => {
    const stops = [pick("07:00", "Cab to Pune airport", "cab", PUNE_HOTEL), pick("09:30", "Flight to Varanasi", "flight", PUNE_AIRPORT), pick("13:00", "BrijRama Palace", "stop", VARANASI)];
    expect([...legEnds(stops)]).toEqual([[1, { mode: "flight", at: "from" }]]);
    const trip = { startDate: "2026-12-16", days: emptyDays(1) };
    const d = draft([null]);
    const r = applyImport(trip, d, planImport(trip, d), stops);
    const saved = r.days[0].stops.map((s) => [s.place, s.leg ?? null]);
    expect(saved).toEqual([["Cab to Pune airport", null], ["Flight to Varanasi", { mode: "flight", at: "from" }], ["BrijRama Palace", null]]);
  });

  it("pinned where it lands: the leg runs into the stop", () => {
    const stops = [pick("06:00", "Hotel in Pune", "stop", PUNE_HOTEL), pick("09:30", "Vande Bharat to Varanasi", "train", VARANASI), pick("19:00", "BrijRama Palace", "stop", VARANASI)];
    expect([...legEnds(stops)]).toEqual([[1, { mode: "train", at: "to" }]]);
  });

  it("looks across days, and by time, not by the order the stops arrive in", () => {
    const stops = [pick("10:00", "BrijRama Palace", "stop", VARANASI, 2), pick("22:00", "Night flight to Varanasi", "flight", PUNE_AIRPORT, 1), pick("20:00", "Dinner", "stop", PUNE_HOTEL, 1)];
    expect(legEnds(stops).get(1)).toEqual({ mode: "flight", at: "from" });
  });

  it("says nothing without a pin, without a far neighbour, or for a road leg", () => {
    expect(legEnds([pick("09:30", "Flight to Varanasi", "flight", null), pick("13:00", "Hotel", "stop", VARANASI)]).size).toBe(0);
    expect(legEnds([pick("09:30", "Flight to Varanasi", "flight", PUNE_AIRPORT), pick("13:00", "Hotel", "stop", PUNE_HOTEL)]).size).toBe(0);
    expect(legEnds([pick("09:30", "Bus to Varanasi", "bus", PUNE_AIRPORT), pick("23:00", "Hotel", "stop", VARANASI)]).size).toBe(0);
  });
});

describe("what counts as an AI import", () => {
  it("long text is read up to the limit, not refused; only something far too long to be a plan is", () => {
    const long = validateInput({ text: "Day 1 " + "x".repeat(170_000) });
    expect(typeof long).toBe("object");
    expect((long as { text: string }).text.length).toBe(150_000);
    expect(validateInput({ text: "x".repeat(400_001) })).toBe("Text is too long");
    expect(validateInput({})).toBe("Nothing to read");
  });

  it("a reply with no stops is not a plan", () => {
    expect(hasStops({ days: [] })).toBe(false);
    expect(hasStops({ days: [{ day: 1, date: null, title: "", stay: "", stops: [] }] })).toBe(false);
    expect(hasStops(null)).toBe(false);
    expect(hasStops(draft(["2026-12-18"]))).toBe(true);
  });
});


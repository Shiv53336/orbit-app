import { afterEach, describe, expect, it, vi } from "vitest";
import type { Day } from "../types";
import { applyImport, planEndDate, planImport, type PickedStop } from "./apply";
import type { ImportDraft } from "./draft";
import { buildGeminiRequest, buildPrompt, parseModelJson, responseText, validateInput } from "./gemini";
import { itemsToLines } from "./pdf";
import { fallbackQuery } from "./pins";
import { handleImport, handleOptions, resetRateLimit } from "./server";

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

  it("keeps the PDF's own day numbers when there are no dates", () => {
    const p = planImport({ startDate: "2026-12-16", days: emptyDays(5) }, draft([null, null], 3));
    expect(p).toMatchObject({ targets: [3, 4], by: "numbers", mismatch: false, draftStart: null });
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
    expect(prompt).toContain("on or after 2026-12-18");
    expect(prompt).toContain('"Kashi"');
    expect(prompt).toContain("Day 1 …");
    expect(prompt).toContain("attached as images");
    expect(body.contents[0].parts[1]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "QUJD" } });
    expect(body.generationConfig.responseFormat.text.mimeType).toBe("application/json");
    expect(body.generationConfig.responseFormat.text.schema.required).toEqual(["title", "days"]);
    expect(buildPrompt({ text: "x" })).not.toContain("on or after");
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
    expect(validateInput({ text: "x".repeat(60_001) })).toBe("Text is too long");
    expect(validateInput({ text: " plan ", startDate: "bad", today: "2026-12-05" })).toEqual({ text: "plan", images: undefined, startDate: undefined, today: "2026-12-05", tripName: undefined });
  });
});

describe("server route", () => {
  afterEach(() => resetRateLimit());
  const req = (body: unknown, headers: Record<string, string> = {}) =>
    new Request("https://orbit.example.com/api/import", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4", ...headers }, body: JSON.stringify(body) });
  const gemini = (reply: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(reply), { status }));
  const ok = { candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "T", days: [{ day: 1, date: null, title: "", stay: "", stops: [{ time: "7:15 AM", estimated: false, place: "Flight", note: "", mode: "flight", mapQuery: "" }] }] }) }] } }] };

  it("is off without a key, and checks origin and client key", async () => {
    expect((await handleImport(req({ text: "x" }), {})).status).toBe(503);
    expect((await handleImport(req({ text: "x" }, { origin: "https://evil.example" }), { GEMINI_API_KEY: "k" })).status).toBe(403);
    expect((await handleImport(req({ text: "x" }), { GEMINI_API_KEY: "k", IMPORT_APP_KEY: "s" })).status).toBe(401);
    expect(handleOptions(new Request("https://orbit.example.com/api/import", { method: "OPTIONS", headers: { origin: "https://localhost" } }), {}).headers.get("access-control-allow-origin")).toBe("https://localhost");
  });

  it("calls Gemini with the key in a header and returns a cleaned draft", async () => {
    const f = gemini(ok);
    const res = await handleImport(req({ text: "Day 1" }, { origin: "https://localhost", "x-orbit-client": "s" }), { GEMINI_API_KEY: "secret", IMPORT_APP_KEY: "s", GEMINI_MODEL: "gemini-test" }, f);
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://localhost");
    const body = (await res.json()) as { draft: ImportDraft; model: string };
    expect(body.model).toBe("gemini-test");
    expect(body.draft.days[0].stops[0]).toMatchObject({ time: "07:15", mode: "flight", mapQuery: "Flight" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/models/gemini-test:generateContent");
    expect(url).not.toContain("secret");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret");
  });

  it("retries with the older schema fields when the API rejects responseFormat", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response('{"error":{"message":"Invalid JSON payload received. Unknown name \\"responseFormat\\""}}', { status: 400 })).mockResolvedValueOnce(new Response(JSON.stringify(ok)));
    const res = await handleImport(req({ text: "Day 1" }), { GEMINI_API_KEY: "k" }, f);
    expect(res.status).toBe(200);
    const second = JSON.parse((f.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
    expect(second.generationConfig.responseMimeType).toBe("application/json");
    expect(second.generationConfig.responseJsonSchema.required).toEqual(["title", "days"]);
    expect(second.generationConfig.responseFormat).toBeUndefined();
  });

  it("maps Gemini errors and rate-limits a busy caller", async () => {
    expect((await handleImport(req({ text: "x" }), { GEMINI_API_KEY: "k" }, gemini({}, 429))).status).toBe(429);
    expect((await handleImport(req({ text: "x" }), { GEMINI_API_KEY: "k" }, gemini({}, 500))).status).toBe(502);
    expect((await handleImport(req({ text: "x" }), { GEMINI_API_KEY: "k" }, gemini({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }))).status).toBe(502);
    expect((await handleImport(req({}), { GEMINI_API_KEY: "k" }, gemini(ok))).status).toBe(400);
    resetRateLimit();
    const f = gemini(ok);
    const codes: number[] = [];
    for (let i = 0; i < 13; i++) codes.push((await handleImport(req({ text: "x" }), { GEMINI_API_KEY: "k" }, f)).status);
    expect(codes.filter((c) => c === 200)).toHaveLength(12);
    expect(codes[12]).toBe(429);
  });
});

describe("helpers", () => {
  it("rebuilds PDF lines from positioned text", () => {
    const lines = itemsToLines([
      { str: "Flight", x: 80, y: 700, h: 10, eol: false },
      { str: "07:15 AM", x: 20, y: 701, h: 10, eol: false },
      { str: "Day 1", x: 20, y: 740, h: 12, eol: true },
      { str: " ", x: 0, y: 600, h: 10, eol: false },
    ]);
    expect(lines).toEqual(["Day 1", "07:15 AM Flight"]);
  });

  it("simplifies a place for a second map search", () => {
    expect(fallbackQuery("Kashi Vishwanath Darshan (Gate 4)")).toBe("Kashi Vishwanath");
    expect(fallbackQuery("Assi Ghat")).toBeNull();
  });
});

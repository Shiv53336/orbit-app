import { describe, expect, it } from "vitest";
import { adviceRateLimited, buildLatePrompt, normalizeAdvice, runLateAdvice, validateLateInput } from "./advice";

const body = {
  day: 2,
  delay: 90,
  nextDay: 3,
  nextDayStart: "09:00",
  stops: [
    { id: "a", time: "07:00", place: "Depart Asifabad", done: true },
    { id: "b", time: "11:00", place: "Lunch in Karimnagar" },
    { id: "c", time: "16:30", place: "Kapila Theertham", closesAt: "17:30" },
  ],
};

describe("running late with AI", () => {
  it("checks what the app sends", () => {
    expect(validateLateInput({ ...body, delay: 0 })).toMatch(/delay/);
    expect(validateLateInput({ ...body, stops: [{ id: "x", time: "9am", place: "y" }] })).toMatch(/id, time and place/);
    const ok = validateLateInput(body);
    expect(typeof ok).toBe("object");
    expect(buildLatePrompt(ok as Exclude<typeof ok, string>)).toContain("id c · 16:30 · Kapila Theertham · closes 17:30");
  });

  it("keeps only suggestions the app can apply", () => {
    const input = validateLateInput(body) as Exclude<ReturnType<typeof validateLateInput>, string>;
    const out = normalizeAdvice(
      {
        suggestions: [
          { kind: "move", stopId: "c", toDay: 3, minutes: 60, title: "Move Kapila Theertham to Day 3", why: "It closes at 17:30." },
          { kind: "skip", stopId: "a", toDay: null, minutes: 30, title: "Skip the done stop", why: "" },
          { kind: "move", stopId: "b", toDay: 9, minutes: 30, title: "Move lunch to Day 9", why: "" },
          { kind: "shorten", stopId: "b", toDay: null, minutes: 300, title: "Shorter lunch", why: "Saves time." },
        ],
      },
      input,
    );
    expect(out.map((s) => s.kind)).toEqual(["move", "shorten"]);
    expect(out[1].minutes).toBe(90);
  });

  it("asks Gemini on the server and returns applicable fixes", async () => {
    const reply = { candidates: [{ content: { parts: [{ text: JSON.stringify({ suggestions: [{ kind: "skip", stopId: "b", toDay: null, minutes: 45, title: "Skip lunch", why: "Eat on the way." }] }) }] } }] };
    const fakeFetch = (async () => new Response(JSON.stringify(reply), { status: 200 })) as typeof fetch;
    const res = await runLateAdvice(body, { GEMINI_API_KEY: "test" }, fakeFetch);
    expect(res).toMatchObject({ ok: true, suggestions: [{ kind: "skip", stopId: "b", minutes: 45 }] });
    expect(await runLateAdvice(body, {}, fakeFetch)).toMatchObject({ ok: false, status: "not_configured" });
  });

  it("limits each person to a few requests at a time", () => {
    const t = 1_000_000;
    for (let i = 0; i < 8; i++) expect(adviceRateLimited("u1", t + i)).toBe(false);
    expect(adviceRateLimited("u1", t + 10)).toBe(true);
    expect(adviceRateLimited("u1", t + 11 * 60_000)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { LIMITS, nameForPlan, normalizeDraft } from "./draft";

const plan = (title: string, dayTitle = "") => normalizeDraft({ title, days: [{ title: dayTitle, stops: [{ time: "07:15", place: "IndiGo 6E-412 flight Pune to Varanasi" }] }] });

describe("the name of a trip made from a plan", () => {
  it("is the plan's own title", () => expect(nameForPlan(plan("Hampi with friends", "Arrival"), "2027-01-02")).toBe("Hampi with friends"));
  it("falls back to the first day's route, then to when it starts", () => {
    expect(nameForPlan(plan("", "Mumbai → Hampi"), "2027-01-02")).toBe("Mumbai → Hampi");
    expect(nameForPlan(plan("", "Day 1"), "2027-12-18")).toBe("Dec 18 trip");
  });
  it("never comes back empty or too long", () => {
    expect(nameForPlan({ title: "  ", days: [] }, "2027-01-02")).toBe("Jan 2 trip");
    expect(nameForPlan({ title: "x".repeat(200), days: [] }, "2027-01-02").length).toBe(LIMITS.title);
  });
});

describe("a plan longer than a trip can be", () => {
  const days = (n: number) => Array.from({ length: n }, (_, i) => ({ day: i + 1, title: `Stage ${i + 1}`, stops: [{ time: "08:00", place: "Depart camp" }] }));

  it("keeps the first 60 days and says how many it left out", () => {
    const draft = normalizeDraft({ title: "Silk Road", days: days(70) });
    expect(LIMITS.days).toBe(60);
    expect(draft.days).toHaveLength(60);
    expect(draft.days.at(-1)?.title).toBe("Stage 60");
    expect(draft.daysLeftOut).toBe(10);
  });

  it("says nothing when every day fits", () => {
    expect(normalizeDraft({ title: "", days: days(60) }).daysLeftOut).toBeUndefined();
    expect(normalizeDraft({ title: "", days: days(14) })).not.toHaveProperty("daysLeftOut");
  });

  it("keeps the count when a cleaned draft is cleaned again (the server, then the phone)", () => {
    const once = normalizeDraft({ title: "", days: days(70) });
    expect(normalizeDraft(JSON.parse(JSON.stringify(once))).daysLeftOut).toBe(10);
    expect(normalizeDraft({ days: days(3), daysLeftOut: "many" }).daysLeftOut).toBeUndefined();
    expect(normalizeDraft({ days: days(3), daysLeftOut: -4 }).daysLeftOut).toBeUndefined();
  });
});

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

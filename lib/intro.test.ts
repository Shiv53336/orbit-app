import { describe, expect, it } from "vitest";
import { LANDMARKS, WHO, homeLandmark, landmarkOrder, leadsToAgency, openingLayout } from "./intro";

describe("who do you travel with", () => {
  it("has an answer for someone who organises trips for clients", () => {
    expect(WHO.map((w) => w.label)).toContain("I organise trips for clients");
  });
  it("sends only that answer on to the agency set-up", () => {
    expect(leadsToAgency("clients")).toBe(true);
    for (const id of ["friends", "family", "partner", "work", "nobody", null]) expect(leadsToAgency(id)).toBe(false);
  });
  it("can finish 'Made for trips with …' for every answer", () => {
    for (const w of WHO) expect(w.as.length).toBeGreaterThan(3);
  });
});

describe("the first landmark", () => {
  it("is the Taj Mahal in India, and wherever the journey has nothing nearer or the zone is unknown", () => {
    for (const tz of ["Asia/Kolkata", "Asia/Calcutta", "Asia/Kathmandu", "Asia/Dhaka", "America/New_York", "Australia/Sydney", "", null, undefined, "nonsense"]) {
      expect(homeLandmark(tz)).toBe("taj-mahal");
    }
  });
  it("is one from the person's part of the world where there is one", () => {
    expect(homeLandmark("Europe/London")).toBe("eiffel");
    expect(homeLandmark("Europe/Paris")).toBe("eiffel");
    expect(homeLandmark("Africa/Dar_es_Salaam")).toBe("pyramids"); // the safari operator in Arusha
    expect(homeLandmark("Africa/Cairo")).toBe("pyramids");
    expect(homeLandmark("Asia/Riyadh")).toBe("pyramids");
    expect(homeLandmark("Asia/Kuala_Lumpur")).toBe("great-wall"); // the Umrah operator in Kuala Lumpur
    expect(homeLandmark("Asia/Shanghai")).toBe("great-wall");
  });
  it("moves that landmark to the front and keeps all four, in their usual order", () => {
    expect(landmarkOrder("taj-mahal")).toEqual(LANDMARKS);
    expect(landmarkOrder("pyramids").map((l) => l.id)).toEqual(["pyramids", "taj-mahal", "eiffel", "great-wall"]);
    expect(landmarkOrder("great-wall").map((l) => l.place)).toEqual(["Beijing · China", "Agra · India", "Paris · France", "Giza · Egypt"]);
  });
});

describe("the opening above the welcome panel", () => {
  it("centres the mark in the space the panel leaves", () => {
    const o = openingLayout(844, 330);
    expect(o.scale).toBe(1);
    expect(o.mid).toBe(257);
    expect(o.y0).toBe((514 - 120) / 2);
    expect(o.y1).toBe((514 - 234) / 2);
  });
  it("never puts the mark or its two lines behind the panel, down to a 320 x 568 phone", () => {
    for (const [h, panel] of [[844, 330], [740, 330], [667, 330], [640, 340], [568, 340], [480, 300]] as const) {
      const o = openingLayout(h, panel);
      expect(o.y1 + 234 * o.scale).toBeLessThanOrEqual(h - panel);
      expect(o.y0 + 120 * o.scale).toBeLessThanOrEqual(h - panel);
      expect(o.y1).toBeGreaterThanOrEqual(56); // clear of the Skip row
    }
  });
  it("shrinks the mark on a short screen, but not to nothing", () => {
    expect(openingLayout(568, 340).scale).toBeLessThan(1);
    expect(openingLayout(568, 340).scale).toBeGreaterThanOrEqual(0.5);
    expect(openingLayout(300, 290).scale).toBe(0.5);
  });
  it("uses the whole screen when there is no panel", () => {
    expect(openingLayout(844, 0)).toEqual({ y0: 362, y1: 305, scale: 1, mid: 422 });
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { homePlace, WIDE_WELCOME } from "./intro";

describe("the place the world opens on", () => {
  it("is the palace in India, and wherever the world has nothing nearer or the zone is unknown", () => {
    for (const tz of ["Asia/Kolkata", "Asia/Calcutta", "Asia/Kathmandu", "Asia/Dhaka", "America/New_York", "Australia/Sydney", "", null, undefined, "nonsense"]) {
      expect(homePlace(tz)).toBe("palace");
    }
  });
  it("is one from the person's part of the world where there is one", () => {
    expect(homePlace("Europe/London")).toBe("tower");
    expect(homePlace("Europe/Paris")).toBe("tower");
    expect(homePlace("Africa/Dar_es_Salaam")).toBe("pyramids"); // the safari operator in Arusha
    expect(homePlace("Africa/Cairo")).toBe("pyramids");
    expect(homePlace("Asia/Riyadh")).toBe("pyramids");
    expect(homePlace("Asia/Kuala_Lumpur")).toBe("pagoda"); // the Umrah operator in Kuala Lumpur
    expect(homePlace("Asia/Shanghai")).toBe("pagoda");
  });
});

describe("the laptop layout", () => {
  it("changes over at the same width in the styles", () => {
    expect(readFileSync("app/globals.css", "utf8")).toMatch(new RegExp(`@media ${WIDE_WELCOME.replace(/[()]/g, "\\$&")} \\{\\s*\\.ij-stage`));
  });
});

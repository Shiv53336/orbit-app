import { afterEach, describe, expect, it } from "vitest";
import { fmtKm } from "./geo";
import { getPrefs, setPrefs } from "./storage";
import { fmtDistance, fmtWhole, getDistanceUnit, inUnit, setDistanceUnit, toKm, unitForRegion } from "./units";

describe("miles or kilometres", () => {
  afterEach(() => setPrefs({ distanceUnit: undefined }));

  it("the United States, the United Kingdom, Myanmar and Liberia start in miles", () => {
    expect(unitForRegion(["en-US"])).toBe("mi");
    expect(unitForRegion(["en-GB", "en"])).toBe("mi");
    expect(unitForRegion(["my-MM"])).toBe("mi");
    expect(unitForRegion(["en-LR"])).toBe("mi");
  });

  it("everywhere else starts in km", () => {
    expect(unitForRegion(["en-IN"])).toBe("km");
    expect(unitForRegion(["fr-FR"])).toBe("km");
    expect(unitForRegion(["en-CA"])).toBe("km");
    expect(unitForRegion(["en"])).toBe("km");
    expect(unitForRegion([])).toBe("km");
    expect(unitForRegion(["not a tag!"])).toBe("km");
  });

  it("the first language that names a region decides", () => {
    expect(unitForRegion(["hi", "en-US"])).toBe("mi");
    expect(unitForRegion(["en-IN", "en-US"])).toBe("km");
  });

  it("a phone on Indian time left on US English stays in km", () => {
    expect(unitForRegion(["en-US"], "Asia/Kolkata")).toBe("km");
    expect(unitForRegion(["en-GB"], "Asia/Calcutta")).toBe("km");
    expect(unitForRegion(["en-US"], "America/Chicago")).toBe("mi");
    // PLN-44: English (US) on a phone where everyone uses kilometres
    for (const zone of ["Africa/Dar_es_Salaam", "Europe/Berlin", "Asia/Dubai", "Asia/Singapore"]) expect(unitForRegion(["en-US"], zone)).toBe("km");
    expect(unitForRegion(["en-GB"], "Europe/London")).toBe("mi");
    expect(unitForRegion(["en-US"], "UTC")).toBe("mi");
  });

  it("is km until someone chooses, outside a browser", () => {
    expect(getDistanceUnit()).toBe("km");
    expect(fmtKm(345)).toBe("345\u00a0km");
  });

  it("the choice is kept with the device's other preferences, like the theme", () => {
    setDistanceUnit("mi");
    expect(getPrefs().distanceUnit).toBe("mi");
    expect(getPrefs().theme).toBe("auto"); // not picked yet: as the phone is set
    expect(getDistanceUnit()).toBe("mi");
    // every distance on screen goes through the one helper
    expect(fmtKm(345)).toBe("214\u00a0mi");
    expect(fmtKm(345, true)).toBe("≈\u00a0214\u00a0mi");
    setDistanceUnit("km");
    expect(fmtKm(345)).toBe("345\u00a0km");
  });

  it("writes distances in either unit", () => {
    expect(fmtDistance(345, false, "km")).toBe("345\u00a0km");
    expect(fmtDistance(345, true, "km")).toBe("≈\u00a0345\u00a0km");
    expect(fmtDistance(1609.344, false, "mi")).toBe("1,000\u00a0mi");
    expect(fmtDistance(11, false, "mi")).toBe("6.8\u00a0mi");
    expect(fmtDistance(2.4, false, "km")).toBe("2.4\u00a0km");
    expect(fmtDistance(0, false, "km")).toBe("under 1\u00a0km");
    expect(fmtDistance(0.4, true, "mi")).toBe("under 0.5\u00a0mi");
  });

  it("writes a whole distance for the trip video's counters", () => {
    expect(fmtWhole(1234.4, "km", "en-US")).toBe("1,234 km");
    expect(fmtWhole(1234.4, "mi", "en-US")).toBe("767 mi");
    expect(fmtWhole(0, "mi")).toBe("0 mi");
  });

  it("turns a typed distance back into km for saving", () => {
    expect(toKm(50, "mi")).toBe(80.467);
    // What was typed comes back as it was (STP-23)
    for (const n of [1, 2, 4, 7, 6.3]) expect(inUnit(toKm(n, "mi"), "mi")).toBe(n);
    expect(toKm(80, "km")).toBe(80);
    expect(inUnit(80, "mi")).toBe(50);
    expect(inUnit(80, "km")).toBe(80);
  });
});

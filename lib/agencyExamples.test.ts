import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agencyExample } from "./agencyExamples";

describe("agencyExample", () => {
  it("keeps the Indian examples in India", () => {
    expect(agencyExample("IN")).toEqual({ name: "Shree Yatra Travels", city: "Pune", phone: "+91 90000 20001", trip: "Kashi yatra", art: "/art/river.jpg" });
  });

  it("uses the phone's own country elsewhere, with nothing from India in it", () => {
    expect(agencyExample("GB")).toMatchObject({ city: "Leeds", phone: "+44 7700 900123" });
    expect(agencyExample("ID")).toMatchObject({ city: "Bandung", phone: "+62 and your number" });
    for (const region of ["GB", "ID", "US", "AE", null]) expect(JSON.stringify(agencyExample(region))).not.toMatch(/yatra|kashi|pune|\+91/i);
  });

  it("fits anywhere while the country is not known", () => {
    expect(agencyExample(null)).toEqual(agencyExample("XX"));
    expect(agencyExample(undefined).phone).toBe("With country code");
  });

  it("only names pictures the app has", () => {
    for (const region of ["IN", "GB", null]) expect(existsSync(`public${agencyExample(region).art}`)).toBe(true);
  });
});

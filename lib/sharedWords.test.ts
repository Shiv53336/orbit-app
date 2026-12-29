import { expect, it } from "vitest";
import { readsLanguage, sharedDay, sharedPlace } from "./sharedWords";

it("a plan in another language opens in English for someone whose phone doesn't have it", () => {
  expect(readsLanguage("Hindi", ["hi-IN", "en"])).toBe(true);
  expect(readsLanguage("hindi", ["en-IN", "hi"])).toBe(true);
  expect(readsLanguage("Hindi", ["en-US"])).toBe(false);
  expect(readsLanguage("Hindi", ["not a language", ""])).toBe(false);
});

it("falls back to the plan's own words where there is no English name", () => {
  expect(sharedPlace({ place: "कश्मीरी गेट", placeEn: "Kashmere Gate" }, true)).toBe("Kashmere Gate");
  expect(sharedPlace({ place: "कश्मीरी गेट" }, true)).toBe("कश्मीरी गेट");
  expect(sharedDay({ title: "दिल्ली", titleEn: "Delhi", stay: "होटल", stops: [] }, true)).toEqual({ title: "Delhi", stay: "होटल" });
  expect(sharedDay({ title: "दिल्ली", titleEn: "Delhi", stops: [] }, false)).toEqual({ title: "दिल्ली", stay: "" });
});

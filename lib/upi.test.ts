import { describe, expect, it } from "vitest";
import { clipText, isValidUpi, stayedInFront, upiPayUrl, usesUpi } from "./upi";

describe("UPI edges", () => {
  it("an ID that ends in a dot or a dash is not one", () => {
    expect(isValidUpi("name@upi.")).toBe(false);
    expect(isValidUpi("name.@upi")).toBe(false);
    expect(isValidUpi("name@upi-")).toBe(false);
    expect(isValidUpi("-name@upi")).toBe(false);
    for (const ok of ["shiv@okhdfcbank", "9876543210@ybl", " Shiv.G@okicici ", "a1@ab", "first.last-2@axis.bank"]) expect(isValidUpi(ok), ok).toBe(true);
    for (const bad of ["shiv", "a@b", "@upi", "name@", "na me@upi"]) expect(isValidUpi(bad), bad).toBe(false);
  });

  it("the note is cut between characters, never through an emoji or an accented letter", () => {
    const note = `Orbit: ${"Goa trip 🏖️ ".repeat(6)}`;
    const cut = clipText(note, 50);
    expect(cut.length).toBeLessThanOrEqual(50);
    // No half of a two-part character at the end
    expect(/[\uD800-\uDBFF]$/.test(cut)).toBe(false);
    expect(cut.endsWith("\uFE0F") || !/\uD83C$/.test(cut)).toBe(true);
    expect(clipText("short", 50)).toBe("short");
    expect(clipText("x".repeat(60), 50)).toHaveLength(50);
    const url = upiPayUrl({ upiId: "asha@upi", name: "Asha", amountPaise: 50000, note: `${"y".repeat(49)}🏖️🏖️` });
    expect(decodeURIComponent(url.split("tn=")[1])).toBe("y".repeat(49));
  });

  it("knows when no UPI app took the link: Orbit never lost focus and is still showing", () => {
    expect(stayedInFront(false, "visible")).toBe(true);
    expect(stayedInFront(true, "visible")).toBe(false);
    expect(stayedInFront(false, "hidden")).toBe(false);
  });
});

it("PRO-3: a UPI ID is asked for only where one can be of use", () => {
  expect(usesUpi({ locale: "en-US", timeZone: "America/New_York" })).toBe(false);
  expect(usesUpi({ locale: "en-GB", timeZone: "Europe/London" })).toBe(false);
  expect(usesUpi({ locale: "hi-IN", timeZone: "Asia/Dubai" })).toBe(true);
  expect(usesUpi({ locale: "en-US", timeZone: "Asia/Calcutta" })).toBe(true);
  expect(usesUpi({ locale: "en-US", timeZone: "America/New_York", upiId: "asha@upi" })).toBe(true);
});

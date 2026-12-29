import { describe, expect, it } from "vitest";
import { chipsToText, stopPatch, tagsProblem, textToChips, type StopForm } from "./stopEdit";
import type { Stop } from "./types";

/** A stop with everything a stop can have */
const full: Stop = {
  id: "a",
  time: "10:00",
  place: "Sarnath",
  note: "Shoes off",
  placeEn: "Sarnath stupa",
  noteEn: "Take your shoes off",
  docId: "d1",
  chips: [
    { text: "Dress code", tone: "amber" },
    { text: "Entry ticket", tone: "rose" },
  ],
  closesAt: "17:00",
  coords: { lat: 25.38, lng: 83.02 },
  legOverride: { km: 12.4, minutes: 35, toStopId: "b" },
  stayMin: 90,
  near: [],
};
const open = (s: Stop, more: Partial<StopForm> = {}): StopForm => ({
  name: s.place,
  note: s.note,
  time: s.time,
  coords: s.coords ?? null,
  tags: chipsToText(s.chips),
  closesAt: s.closesAt ?? null,
  stayMin: s.stayMin ?? null,
  fixed: !!s.fixedTime,
  fixedAlready: !!s.fixedTime,
  leg: null,
  newNext: false,
  ...more,
});

describe("stopPatch", () => {
  it("is empty when nothing was changed", () => {
    expect(stopPatch(full, open(full))).toEqual({});
  });
  it("changes only the time, so tag colours, 12.4 km and the old ticket link stay", () => {
    const patch = stopPatch(full, open(full, { time: "10:15" }));
    expect(patch).toEqual({ time: "10:15" });
    expect({ ...full, ...patch }).toMatchObject({ docId: "d1", chips: full.chips, legOverride: { km: 12.4 } });
  });
  it("keeps the colour of the tags that were there when another is added", () => {
    const patch = stopPatch(full, open(full, { tags: "Entry ticket, Dress code, Lift" }));
    expect(patch.chips?.slice(0, 2)).toEqual([full.chips![1], full.chips![0]]);
    expect(patch.chips?.[2].text).toBe("Lift");
  });
  it("drops an English copy that no longer says the same", () => {
    const note = stopPatch(full, open(full, { note: "Shoes off, socks on" }));
    expect(note).toEqual({ note: "Shoes off, socks on", noteEn: undefined });
    expect("noteEn" in note).toBe(true);
    const name = stopPatch(full, open(full, { name: "Deer park" }));
    expect(Object.keys(name).sort()).toEqual(["noteEn", "place", "placeEn"]);
  });
  it("ends the search for a pin once the stop has one or another name", () => {
    const waiting: Stop = { id: "b", time: "09:00", place: "Camp", note: "", coords: null, pinQuery: "Camp, Ladakh" };
    expect(stopPatch(waiting, open(waiting, { time: "09:30" }))).toEqual({ time: "09:30" });
    expect("pinQuery" in stopPatch(waiting, open(waiting, { name: "Base camp" }))).toBe(true);
    expect("pinQuery" in stopPatch(waiting, open(waiting, { coords: { lat: 34, lng: 77 } }))).toBe(true);
  });
  it("clears what was emptied, and takes the way on that was typed", () => {
    expect(stopPatch(full, open(full, { closesAt: "", stayMin: null, coords: null, tags: "" }))).toEqual({ closesAt: null, stayMin: null, coords: null, chips: [] });
    const leg = { legOverride: null, legTime: { minutes: 50, toStopId: "b" } };
    expect(stopPatch(full, open(full, { leg }))).toEqual(leg);
  });
  it("lets go of a way on that can't say which stop it led to, once another one follows", () => {
    const old: Stop = { ...full, legOverride: { km: 9, minutes: 20 } };
    expect(stopPatch(old, open(old, { newNext: true }))).toEqual({ legOverride: null });
    expect(stopPatch(full, open(full, { newNext: true }))).toEqual({});
  });
  it("saves the Fixed time switch only when it was turned", () => {
    expect(stopPatch(full, open(full, { fixed: true, fixedAlready: true }))).toEqual({});
    expect(stopPatch(full, open(full, { fixed: false, fixedAlready: true }))).toEqual({ fixedTime: false });
  });
});

describe("textToChips", () => {
  it("takes six tags at most and skips empty ones", () => {
    expect(textToChips("a, ,b,c،d,e,f,g").map((c) => c.text)).toEqual(["a", "b", "c", "d", "e", "f", "g"]);
  });
});

describe("tags that don't fit", () => {
  it("says so before anything is left out (STP-20)", () => {
    const seven = "Carry a government photo ID for every person, Socks, Water, Cash, Hat, Torch, No cameras";
    expect(tagsProblem(seven)).toBeNull();
    expect(textToChips(seven).map((c) => c.text)).toEqual(seven.split(", "));
    expect(tagsProblem("x".repeat(61))).toContain("61 letters");
    expect(tagsProblem(Array.from({ length: 14 }, (_, i) => `t${i}`).join(", "))).toContain("Take out 2");
  });
});

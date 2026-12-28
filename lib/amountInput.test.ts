import { describe, expect, it } from "vitest";
import { amountMarks, rawAmount, readableAmount, shownAmount, typeAmount, type AmountMarks } from "./amountInput";
import { amountNote, parseRupees } from "./money";

const IN = amountMarks("en-IN");
const US = amountMarks("en-US");
const DE = amountMarks("de-DE");
const FR = amountMarks("fr-FR");
const CH = amountMarks("de-CH");

/** Types one key at a time, as in the box: each key lands at the end of what is shown. */
function type(keys: string, marks: AmountMarks, start = "") {
  let raw = start;
  for (const k of keys) raw = typeAmount(raw, shownAmount(raw, marks) + k, marks).raw;
  return { raw, shown: shownAmount(raw, marks), read: parseRupees(readableAmount(raw, marks)) };
}

describe("the amount box", () => {
  it("adds the marks of the person's own region", () => {
    expect(type("1200", IN).shown).toBe("1,200");
    expect(type("1234567", IN).shown).toBe("12,34,567");
    expect(type("1234567", US).shown).toBe("1,234,567");
    expect(type("1234567", DE).shown).toBe("1.234.567");
    expect(type("1234567", FR).shown.replace(/\s/g, " ")).toBe("1 234 567");
    expect(type("1234567.5", CH).shown).toMatch(/^1.234.567\.5$/);
    for (const m of [IN, US, DE, FR, CH]) expect(type("1234567", m).read).toBe(1234567_00);
  });

  it("leaves amounts typed with marks of their own as they were typed, and reads them as before", () => {
    const cases: [string, number][] = [
      ["12,50", 12_50],
      ["8.900", 8900_00],
      ["1,200", 1200_00],
      ["1,45,000", 145000_00],
      ["1,200,000", 1200000_00],
      ["1.234,56", 1234_56],
      ["0.50", 50],
    ];
    for (const m of [IN, US, DE, FR, CH])
      for (const [keys, minor] of cases) {
        const t = type(keys, m);
        expect([keys, t.shown, t.read]).toEqual([keys, keys, minor]);
        expect(t.read).toBe(parseRupees(keys));
      }
  });

  it("a comma typed after a mark Orbit added is still the person's decimal mark", () => {
    // 1200 is shown as "1,200"; then ",50" is typed
    const t = type("1200,50", IN);
    expect([t.raw, t.shown, t.read]).toEqual(["1200,50", "1200,50", 1200_50]);
    expect(amountNote(readableAmount(t.raw, IN))).toBe("Read as ₹1,200.50");
    expect(type("1200.50", IN)).toMatchObject({ shown: "1,200.50", read: 1200_50 });
    expect(type("1200,50", DE)).toMatchObject({ shown: "1.200,50", read: 1200_50 });
  });

  it("reads the region's own decimal mark without asking, and still says how it read any other", () => {
    expect(amountNote(readableAmount("12,50", DE), "EUR")).toBeNull();
    expect(amountNote(readableAmount("12,50", IN))).toBe("Read as ₹12.50");
    expect(amountNote(readableAmount("8.900", IN))).toBe("Read as ₹8,900");
  });

  it("shows a saved amount the same way when it is edited", () => {
    expect(shownAmount(rawAmount(42000_00, IN), IN)).toBe("42,000");
    expect(shownAmount(rawAmount(1234567_05, IN), IN)).toBe("12,34,567.05");
    expect(shownAmount(rawAmount(1234567_05, DE), DE)).toBe("1.234.567,05");
    for (const m of [IN, US, DE, FR, CH]) for (const minor of [1, 50, 99999, 1200_00, 1234567_89]) expect(parseRupees(readableAmount(rawAmount(minor, m), m))).toBe(minor);
  });

  it("keeps the caret beside the same figure when marks come and go", () => {
    // 1,200 with the caret after the 1: a 5 typed there
    expect(typeAmount("1200", "15,200", IN, { caret: 2 })).toEqual({ raw: "15200", caret: 2 });
    // and one more: 1,59,200, the caret after the 9 has a mark before it now
    expect(typeAmount("15200", "159,200", IN, { caret: 3 })).toEqual({ raw: "159200", caret: 4 });
    // back again
    expect(typeAmount("159200", "1,5,200", IN, { caret: 3 })).toEqual({ raw: "15200", caret: 2 });
  });

  it("deleting only a mark deletes the figure beside it", () => {
    expect(typeAmount("1200", "1200", IN, { caret: 1 })).toEqual({ raw: "200", caret: 0 });
    expect(typeAmount("1200", "1200", IN, { caret: 1, forward: true })).toEqual({ raw: "100", caret: 1 });
  });

  it("takes something pasted over all of it as it is", () => {
    expect(typeAmount("1200", "1,20", IN, { all: true }).raw).toBe("1,20");
    expect(typeAmount("1200", "₹ 1,45,000", IN, { all: true }).raw).toBe("1,45,000");
    expect(typeAmount("1200", "", IN, { all: true })).toEqual({ raw: "", caret: 0 });
  });

  it("keeps a minus and zeros in front, so the form can say what is wrong", () => {
    expect(type("-50", IN).raw).toBe("-50");
    expect(type("007", IN).shown).toBe("007");
  });

  it("falls back to plain marks for a language tag the phone does not know", () => {
    expect(shownAmount("1200", amountMarks("not a tag"))).toBe("1,200");
  });
});

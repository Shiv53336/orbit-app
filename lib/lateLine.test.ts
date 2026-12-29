import { describe, expect, it } from "vitest";
import { lateLine, probablyOver } from "./cutoff";

const next = { time: "20:30" };
const at = (h: number, m = 0) => h * 60 + m;

describe("lateLine", () => {
  it("says when to leave while there is time", () => {
    expect(lateLine(next, "Pandharpur", 405, at(12))).toEqual({ tone: "ok", late: 0, text: "Leave by 1:45 PM for Pandharpur" });
  });
  it("says how late you'd be when there isn't", () => {
    expect(lateLine(next, "Pandharpur", 405, at(15, 42))).toEqual({ tone: "late", late: 117, text: "Leave now: Pandharpur around 10:27 PM, 1 h 57 min late" });
  });
  it("goes by the closing time when there is one", () => {
    // An hour there before 6:00 PM: the last moment to arrive is 5:00 PM, an hour behind the plan
    const temple = { time: "16:00", closesAt: "18:00" };
    expect(lateLine(temple, "the temple", 60, at(15, 30))).toEqual({ tone: "ok", late: 30, text: "Leave by 4:00 PM for the temple" });
    expect(lateLine(temple, "the temple", 60, at(16, 30))?.text).toBe("Leave now: the temple around 5:30 PM, and it closes at 6:00 PM");
    expect(lateLine(temple, "the temple", 60, at(17, 30))?.text).toBe("Leave now: the temple around 6:30 PM, after it closes");
    // Half an hour is enough there
    expect(lateLine({ ...temple, stayMin: 30 }, "the temple", 60, at(16, 30))?.text).toBe("Leave by 4:30 PM for the temple");
  });
  it("never gives a clock time for tomorrow, and nothing without a drive", () => {
    expect(lateLine({ time: "22:00" }, "the hotel", 240, at(21))?.text).toBe("Leave now: the hotel after midnight, 3 h late");
    expect(lateLine(next, "Pandharpur", null, at(12))).toBeNull();
    expect(lateLine(undefined, "", 10, at(12))).toBeNull();
  });
});

describe("probablyOver", () => {
  it("once it has closed, or three hours on", () => {
    expect(probablyOver({ time: "08:30", closesAt: "09:00" }, at(15))).toBe(true);
    expect(probablyOver({ time: "08:30", closesAt: "18:00" }, at(15))).toBe(false);
    expect(probablyOver({ time: "08:30" }, at(10))).toBe(false);
    expect(probablyOver({ time: "08:30" }, at(12))).toBe(true);
    expect(probablyOver({ time: "08:30", done: true }, at(15))).toBe(false);
  });
});

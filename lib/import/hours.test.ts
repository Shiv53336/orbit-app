import { describe, expect, it } from "vitest";
import { closingAt, openRanges, saidClosing } from "./hours";

describe("opening hours in a plan's own words", () => {
  const h = (t: string) => openRanges(t).map((r) => [r.from / 60, r.to / 60]);
  it("reads ranges with and without AM and PM", () => {
    expect(h("4:30 AM – 3:30 PM; 6 PM – 9 PM")).toEqual([[4.5, 15.5], [18, 21]]);
    expect(h("7 AM – 1 PM; 2 PM – 8:30 PM")).toEqual([[7, 13], [14, 20.5]]);
    expect(h("5 – 6 AM (in the queue by 4:30)")).toEqual([[5, 6]]);
    expect(h("Morning prayer 6–7:15 AM; Open visit 9–12, 1:15–6, 6:45–9")).toEqual([[6, 7.25], [9, 12], [13.25, 18], [18.75, 21]]);
    expect(h("11:45–12 AM")).toEqual([[11.75, 12]]);
    expect(h("Morning and evening, check timings in advance")).toEqual([]);
    expect(h("09:00 - 17:30")).toEqual([[9, 17.5]]);
  });
  it("says when it shuts on somebody who is there at a time", () => {
    expect(closingAt("6 AM – 12:30 PM; 4 PM – 8:30 PM", "09:30")).toBe("12:30");
    expect(closingAt("6 AM – 12:30 PM; 4 PM – 9 PM", "19:30")).toBe("21:00");
    expect(closingAt("8 AM – 4 PM", "14:45")).toBe("16:00");
    expect(closingAt("8:30–10, 10:30–11:10, 11:45–12 AM; 5–6:15, 6:45–7:20 PM", "09:45")).toBe("12:00");
    expect(closingAt("6:45 PM – 9 PM", "20:45")).toBe("21:00");
    expect(closingAt("8 AM – 4 PM", "17:00")).toBeNull();
    expect(closingAt("6 PM – 9 PM", "09:00")).toBeNull();
    expect(saidClosing("evening darshan (until 9 PM)", "19:30")).toBe("21:00");
    expect(saidClosing("until 12", "10:00")).toBeNull();
  });
});

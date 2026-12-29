import { afterEach, describe, expect, it, vi } from "vitest";
import { cellsBefore, firstWeekday, weekdayNames } from "./week";

const phone = (info: object) =>
  vi.stubGlobal("Intl", {
    ...Intl,
    Locale: class {
      constructor(tag: string) {
        if (tag === "bad") throw new RangeError("Incorrect locale information provided");
        Object.assign(this, info);
      }
    },
  });

describe("firstWeekday", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks the phone, in the new way and the old one", () => {
    phone({ getWeekInfo: () => ({ firstDay: 7 }) });
    expect(firstWeekday("en-US")).toBe(7);
    phone({ weekInfo: { firstDay: 6 } });
    expect(firstWeekday("ar-EG")).toBe(6);
  });
  it("is Monday when the phone does not say", () => {
    phone({});
    expect(firstWeekday("en-US")).toBe(1);
    expect(firstWeekday("bad")).toBe(1);
    expect(firstWeekday(undefined)).toBe(1);
    phone({ getWeekInfo: () => ({}) });
    expect(firstWeekday("en-US")).toBe(1);
  });
});

describe("the calendar's columns", () => {
  it("start on the week's first day", () => {
    expect(weekdayNames(1)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(weekdayNames(7)[0]).toBe("Sun");
    expect(weekdayNames(6).slice(0, 3)).toEqual(["Sat", "Sun", "Mon"]);
  });
  it("put the 1st under its own name", () => {
    // 1 January 2027 is a Friday, 1 August 2027 a Sunday
    for (const first of [1, 6, 7]) {
      expect(weekdayNames(first)[cellsBefore(2027, 0, first)]).toBe("Fri");
      expect(weekdayNames(first)[cellsBefore(2027, 7, first)]).toBe("Sun");
    }
  });
});

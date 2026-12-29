import { describe, expect, it } from "vitest";
import { NO_DATES, dayDate, fmtDateRange, fmtMonthDay, fmtSpan, fmtTripRange, fmtWeekdayMonthDay, hasDates, sortTripsByPhase, tripPhase, tripSpan, tripStatusText } from "./dates";
import { spanOf } from "./homeTrip";
import { planImport } from "./import/apply";
import { photosKeptUntil, keepUntilFrom } from "./plans";
import { dateOf, sayDay, weekdayOf } from "./planWords";
import type { Trip } from "./types";

const days = (n: number) => Array.from({ length: n }, () => ({ title: "", stops: [] }));
const trip = (n = 4, startDate = NO_DATES) => ({ startDate, days: days(n) }) as unknown as Trip;
const now = new Date(2026, 11, 29, 10, 30);

describe("a trip whose dates nobody has picked", () => {
  it("is ahead, and never on or over", () => {
    expect(hasDates(trip())).toBe(false);
    expect(hasDates(trip(4, "2027-01-05"))).toBe(true);
    expect(tripPhase(trip(), now).phase).toBe("upcoming");
    expect(tripPhase(trip(), new Date(2060, 0, 1)).phase).toBe("upcoming");
    expect(sortTripsByPhase([trip(), trip(4, "2027-08-05")], now)[0].startDate).toBe("2027-08-05");
  });
  it("says so instead of a date, everywhere", () => {
    const t = trip();
    expect(tripSpan(t)).toBe("4 days, dates to pick");
    expect(spanOf(t, now)).toBe("4 days, dates to pick");
    expect(fmtTripRange(t)).toBe("4 days, no dates yet");
    expect(tripStatusText(t, now)).toBe("No dates yet");
    expect(fmtDateRange(NO_DATES, "2999-01-04", true)).toBe("No dates yet");
    const third = dayDate(t, 3);
    for (const say of [fmtMonthDay, fmtWeekdayMonthDay, sayDay, (d: Date) => weekdayOf(d, "long"), (d: Date) => `${weekdayOf(d)} ${dateOf(d)}`]) expect(say(third)).toBe("Day 3");
    expect(fmtSpan("2999-01-02", "2999-01-03")).toBe("Days 2 to 3");
    expect(dateOf(dayDate(trip(40), 33))).toBe(33);
  });
  it("takes the dates of a plan that is imported into it", () => {
    const draft = { title: "", days: [{ day: 1, title: "", date: "2027-03-04", stops: [] }, { day: 2, title: "", date: "2027-03-05", stops: [] }] } as unknown as Parameters<typeof planImport>[1];
    const plan = planImport(trip(), draft);
    expect(plan).toMatchObject({ startDate: "2027-03-04", targets: [1, 2], mismatch: false, canMoveStart: false });
  });
  it("does not keep its photos online for a thousand years", () => {
    const keepUntil = keepUntilFrom("free", Date.parse(`${NO_DATES}T00:00:00Z`), now.getTime());
    expect(photosKeptUntil({ plan: "free", terms: 99, keepUntil } as never)).toBeLessThan(new Date(2029, 0, 1).getTime());
  });
});

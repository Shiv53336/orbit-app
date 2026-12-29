import { describe, expect, it } from "vitest";
import { delayOutcome, lateLine, probablyOver } from "./cutoff";
import { closingMin } from "./dayTimes";
import { normalizeDraft } from "./import/draft";
import { missedCutoffs } from "./reorder";
import type { Stop } from "./types";

const stop = (id: string, time: string, extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });
const names = (d: { stops: { place: string; time: string }[] }) => d.stops.map((s) => `${s.time} ${s.place}`);

describe("a plan whose day runs past midnight", () => {
  it("dinner 18:00, flight 23:30, arrival 01:15: the arrival is the next day's first stop, not this day's", () => {
    const draft = normalizeDraft({
      days: [
        { day: 1, date: "2027-01-10", stops: [{ time: "18:00", place: "Dinner" }, { time: "23:30", place: "Flight to Delhi" }, { time: "01:15", place: "Arrive Delhi" }, { time: "02:00", place: "Hotel check-in" }] },
        { day: 2, date: "2027-01-11", stops: [{ time: "09:00", place: "Red Fort" }] },
      ],
    });
    expect(names(draft.days[0])).toEqual(["18:00 Dinner", "23:30 Flight to Delhi"]);
    expect(names(draft.days[1])).toEqual(["01:15 Arrive Delhi", "02:00 Hotel check-in", "09:00 Red Fort"]);
  });

  it("on the plan's last day the arrival gets a day of its own, with the next date", () => {
    const draft = normalizeDraft({ days: [{ day: 3, date: "2027-01-12", stops: [{ time: "20:00", place: "Dinner" }, { time: "23:50", place: "Flight home" }, { time: "02:10", place: "Land in Pune" }] }] });
    expect(draft.days.map((d) => [d.day, d.date])).toEqual([[3, "2027-01-12"], [4, "2027-01-13"]]);
    expect(names(draft.days[1])).toEqual(["02:10 Land in Pune"]);
  });

  it("when the next day in the plan is further on, the stops still land on the day after", () => {
    const draft = normalizeDraft({ days: [{ day: 1, stops: [{ time: "22:00", place: "Night train" }, { time: "04:30", place: "Arrive Hampi" }] }, { day: 3, stops: [{ time: "10:00", place: "Temple" }] }] });
    expect(draft.days.map((d) => d.day)).toEqual([1, 2, 3]);
    expect(names(draft.days[1])).toEqual(["04:30 Arrive Hampi"]);
  });

  it("'midnight: rest' as the last line stays at the end of its own day", () => {
    const draft = normalizeDraft({ days: [{ day: 1, stops: [{ time: "06:00", place: "Leave Delhi" }, { time: "18:30", place: "Ganga Aarti" }, { time: "00:00", place: "Rest" }] }, { day: 2, stops: [{ time: "09:30", place: "Laxman Jhula" }] }] });
    expect(names(draft.days[0])).toEqual(["06:00 Leave Delhi", "18:30 Ganga Aarti", "23:59 Rest"]);
    expect(names(draft.days[1])).toEqual(["09:30 Laxman Jhula"]);
  });

  it("an early start is not a midnight crossing, and neither is a made-up time", () => {
    const early = normalizeDraft({ days: [{ day: 1, stops: [{ time: "04:30", place: "Sunrise point" }, { time: "09:00", place: "Breakfast" }, { time: "19:00", place: "Dinner" }] }] });
    expect(early.days).toHaveLength(1);
    expect(names(early.days[0])).toEqual(["04:30 Sunrise point", "09:00 Breakfast", "19:00 Dinner"]);
    const guessed = normalizeDraft({ days: [{ day: 1, stops: [{ time: "21:00", place: "Dinner" }, { time: "01:00", place: "Somewhere", estimated: true }] }] });
    expect(guessed.days).toHaveLength(1);
  });
});

describe("a closing time after midnight", () => {
  it("dinner at 21:30 at a place open till 01:00 closes after midnight, not 20 hours before", () => {
    const bar = stop("bar", "21:30", { closesAt: "01:00" });
    expect(closingMin(bar)).toBe(25 * 60);
    const out = delayOutcome([bar], 30, null);
    expect(out.level).toBe("green");
    expect(out.checks[0].buffer).toBe(180);
    expect(missedCutoffs([bar])).toEqual([]);
    expect(probablyOver(bar, 23 * 60)).toBe(false);
    expect(lateLine(bar, "the bar", 20, 22 * 60)?.tone).toBe("ok");
  });

  it("an ordinary closing time reads as before, also when the stop is planned after it", () => {
    expect(closingMin(stop("temple", "10:00", { closesAt: "12:30" }))).toBe(750);
    // Planned for 18:00 at a place that shuts at 17:00: a real miss, not "open till tomorrow"
    const late = stop("fort", "18:00", { closesAt: "17:00" });
    expect(closingMin(late)).toBe(17 * 60);
    expect(missedCutoffs([late])).toEqual([late]);
    // A dawn market that shuts at 05:00, planned for 04:00
    expect(closingMin(stop("market", "04:00", { closesAt: "05:00" }))).toBe(300);
    expect(closingMin(stop("x", "10:00"))).toBeNull();
  });
});

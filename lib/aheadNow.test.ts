import { describe, expect, it } from "vitest";
import { aheadNow, liveDelay, shiftPlan } from "./cutoff";
import type { Stop } from "./types";

const stop = (id: string, time: string, extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });
const at = (h: number, m = 0) => h * 60 + m;

describe("Running late, with earlier stops nobody ticked", () => {
  const day = [stop("temple", "09:00", { closesAt: "11:00" }), stop("lunch", "13:00"), stop("fort", "15:30", { closesAt: "17:30" }), stop("dinner", "19:30")];

  it("at 3 pm the 09:00 temple is behind the group: it is not shifted, checked or counted as lateness", () => {
    const seen = aheadNow(day, at(15));
    expect(seen.filter((s) => s.done).map((s) => s.id)).toEqual(["temple"]);
    const plan = shiftPlan(seen, 30, [], null);
    expect(plan.kept.map((k) => k.stop.id)).toEqual(["lunch", "fort", "dinner"]);
    expect(plan.outcome.checks.map((c) => c.stop.id)).toEqual(["fort"]);
    // Untouched, the temple made the group look six hours late and raised a warning for a place they had left
    expect(liveDelay(day, at(15))).toBe(360);
    expect(liveDelay(seen, at(15))).toBe(120);
    expect(shiftPlan(day, 30, [], null).outcome.checks.map((c) => c.stop.id)).toContain("temple");
  });

  it("a stop is only behind once its time has come, and a recent one still counts as where the group is", () => {
    // 13:00 lunch at 14:30: started, not yet three hours ago
    expect(aheadNow(day, at(14, 30)).find((s) => s.id === "lunch")?.done).toBeUndefined();
    // The fort closes at 17:30; at 15:00 its time hasn't come
    expect(aheadNow(day, at(15)).find((s) => s.id === "fort")?.done).toBeUndefined();
    // Three hours on with no tick: moved on
    expect(aheadNow(day, at(16, 5)).find((s) => s.id === "lunch")?.done).toBe(true);
  });

  it("changes nothing that is saved: the stops themselves are not marked done", () => {
    aheadNow(day, at(22));
    expect(day.every((s) => s.done === undefined)).toBe(true);
  });
});

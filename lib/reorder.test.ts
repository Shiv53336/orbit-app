import { describe, expect, it } from "vitest";
import { intoSlots, missedCutoffs, moveItem, timeSlots, withTimes } from "./reorder";
import type { Day, Stop } from "./types";

const stop = (id: string, time: string, extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });
const day = [stop("lunch", "11:00"), stop("temple", "13:30", { closesAt: "18:00" }), stop("falls", "16:30", { closesAt: "17:30" }), stop("hotel", "19:00")];

describe("reorder: stops swap time slots", () => {
  it("moves an item", () => {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 9)).toEqual(["b", "c", "a"]);
  });
  it("keeps the day's times and moves the stops between them", () => {
    const slots = timeSlots(day);
    const order = moveItem(day, 2, 1); // falls before the temple
    const out = intoSlots(order, slots);
    expect(out.map((s) => `${s.id}@${s.time}`)).toEqual(["lunch@11:00", "falls@13:30", "temple@16:30", "hotel@19:00"]);
  });
  it("warns when a stop would start after it closes", () => {
    const out = intoSlots(moveItem(day, 2, 3), timeSlots(day)); // falls last, at 19:00
    expect(missedCutoffs(out).map((s) => s.id)).toEqual(["falls"]);
  });
  it("drops a typed drive time once the stop's time changes", () => {
    const withLeg = [stop("a", "09:00", { legOverride: { km: 10, minutes: 20 } }), stop("b", "10:00")];
    const out = intoSlots(moveItem(withLeg, 0, 1), timeSlots(withLeg));
    expect(out[1].legOverride).toBeNull();
  });
  it("writes times onto the trip as it is now", () => {
    const days: Day[] = [{ title: "", stops: [...day, stop("new", "20:00")] }];
    const next = withTimes(days, 1, { falls: "13:30", temple: "16:30" });
    expect(next[0].stops.find((s) => s.id === "falls")!.time).toBe("13:30");
    expect(next[0].stops.find((s) => s.id === "new")!.time).toBe("20:00");
  });
});

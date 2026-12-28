import { describe, expect, it } from "vitest";
import { daysInUse, resizeDays, shrinkBlocker, withStop } from "./ops";
import type { Day, Stop } from "./types";

const stop = (id: string, time: string): Stop => ({ id, time, place: id, note: "" });
const days: Day[] = [
  { title: "One", stops: [stop("a", "09:00"), stop("b", "13:00")] },
  { title: "Two", stops: [stop("c", "10:00")] },
];

describe("withStop", () => {
  it("adds a new stop in time order", () => {
    expect(withStop(days, 2, stop("d", "08:00"))[1].stops.map((s) => s.id)).toEqual(["d", "c"]);
  });

  it("updates a stop where it is", () => {
    const out = withStop(days, 1, { ...stop("b", "08:30"), place: "Fort" });
    expect(out[0].stops.map((s) => s.id)).toEqual(["b", "a"]);
    expect(out[0].stops[0].place).toBe("Fort");
    expect(out[1]).toBe(days[1]);
  });

  it("moves a stop to another day without leaving a copy behind", () => {
    const out = withStop(days, 2, stop("b", "13:00"));
    expect(out[0].stops.map((s) => s.id)).toEqual(["a"]);
    expect(out[1].stops.map((s) => s.id)).toEqual(["c", "b"]);
  });

  it("keeps what the leader added near a stop when the stop is edited or moved", () => {
    const near = [{ id: "n1", kind: "toilets" as const, text: "Clean toilets at the east gate, free", by: "u1", at: 1 }];
    const withNear: Day[] = [{ title: "One", stops: [stop("a", "09:00"), { ...stop("b", "13:00"), near }] }, days[1]];
    // the stop form builds the stop again from its own fields, without `near`
    expect(withStop(withNear, 1, { ...stop("b", "14:00"), place: "Fort" })[0].stops[1].near).toEqual(near);
    expect(withStop(withNear, 2, stop("b", "14:00"))[1].stops[1].near).toEqual(near);
    // an edit that names `near` itself wins, and a stop without any gains nothing
    expect(withStop(withNear, 1, { ...stop("b", "14:00"), near: [] })[0].stops[1].near).toEqual([]);
    expect("near" in withStop(withNear, 1, stop("a", "09:30"))[0].stops[0]).toBe(false);
  });
});

describe("changing a trip's length", () => {
  const none = { photos: [], expenses: [], docs: [] };

  it("adds empty days at the end and cuts from the end", () => {
    const longer = resizeDays(days, 4);
    expect(longer.map((d) => d.title)).toEqual(["One", "Two", "Day 3 Highlights", "Day 4 Highlights"]);
    expect(longer[3].stops).toEqual([]);
    expect(resizeDays(days, 1).map((d) => d.title)).toEqual(["One"]);
  });

  it("won't cut days that still hold stops or things placed on them", () => {
    expect(daysInUse({ days }, 1, none)).toBe(true);
    const quiet: Day[] = [...days, { title: "Three", stops: [] }];
    expect(shrinkBlocker({ days: quiet }, 2, none)).toBeNull();
    expect(shrinkBlocker({ days: quiet }, 2, { ...none, photos: [{ day: 3 } as never] })).toBe("Day 3 still has stops, photos, expenses or docs. Move them first.");
    expect(shrinkBlocker({ days }, 1, none)).toBe("Day 2 still has stops, photos, expenses or docs. Move them first.");
    expect(shrinkBlocker({ days: quiet }, 1, none)).toBe("Days 2–3 still have stops, photos, expenses or docs. Move them first.");
    expect(shrinkBlocker({ days }, 5, none)).toBeNull();
  });
});

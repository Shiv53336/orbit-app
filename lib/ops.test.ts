import { describe, expect, it } from "vitest";
import { withStop } from "./ops";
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
});

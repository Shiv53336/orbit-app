import { describe, expect, it } from "vitest";
import { holdBy, swipeEnds } from "./planHold";

describe("a swipe that marks a stop done", () => {
  it("is done past a third of the way, or sooner with a flick", () => {
    expect(swipeEnds(170, 360, 0, true)).toBe("done");
    expect(swipeEnds(80, 360, 1200, true)).toBe("done");
    expect(swipeEnds(80, 360, 200, true)).toBe("back");
    expect(swipeEnds(40, 360, 2000, true)).toBe("back");
  });
  it("changes nothing when the phone breaks the touch off", () => {
    expect(swipeEnds(170, 360, 0, false)).toBe("back");
    expect(swipeEnds(340, 360, 2000, false)).toBe("back");
  });
});

describe("the list as a stop is marked done", () => {
  const view = { top: 0, bottom: 760 };
  it("follows what changed above the stop", () => {
    expect(holdBy(420, 439, view)).toBe(19);
    expect(holdBy(420, 390, view)).toBe(-30);
    expect(holdBy(420, 420, view)).toBe(0);
  });
  it("leaves the page alone when the stop is out of sight", () => {
    expect(holdBy(-300, -250, view)).toBe(0);
    expect(holdBy(900, 950, view)).toBe(0);
  });
});

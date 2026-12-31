import { describe, expect, it } from "vitest";
import { leavePlan, type LeaveCase } from "./leaving";

const page: LeaveCase = { page: true, way: "right", reduced: false, morph: false, wide: false, under: false, next: null };
const sheet: LeaveCase = { ...page, page: false, way: "down" };

describe("how a page or a sheet leaves", () => {
  it("goes out the way it came in", () => {
    expect(leavePlan(page)).toEqual({ above: false, move: "right" });
    expect(leavePlan({ ...page, way: "fade" })).toEqual({ above: false, move: "fade" });
    expect(leavePlan(sheet)).toEqual({ above: false, move: "down" });
  });
  it("leaves in front of the page it was opened over", () => {
    expect(leavePlan({ ...page, under: true })).toEqual({ above: true, move: "right" });
    expect(leavePlan({ ...sheet, under: true })).toEqual({ above: true, move: "down" });
  });
  it("fades in the middle of a wide window", () => {
    expect(leavePlan({ ...page, wide: true })?.move).toBe("fade");
    expect(leavePlan({ ...sheet, wide: true })?.move).toBe("fade");
  });
  it("stands still while the next page comes in over it", () => {
    expect(leavePlan({ ...page, next: "page" })).toEqual({ above: false, move: "still" });
    // A choice in a menu: the menu slides down as the page comes
    expect(leavePlan({ ...sheet, next: "page" })).toEqual({ above: false, move: "down" });
    expect(leavePlan({ ...sheet, next: "sheet" })).toEqual({ above: false, move: "down" });
  });
  it("shows nothing with less motion, while a trip opens from its picture, or between two others", () => {
    expect(leavePlan({ ...page, reduced: true })).toBeNull();
    expect(leavePlan({ ...page, morph: true })).toBeNull();
    expect(leavePlan({ ...page, under: true, next: "page" })).toBeNull();
    expect(leavePlan({ ...sheet, under: true, next: "sheet" })).toBeNull();
  });
});

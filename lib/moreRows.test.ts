import { describe, expect, it } from "vitest";
import { rowsFor, rowsIn } from "./moreRows";

describe("a long list is drawn as far as it is needed", () => {
  it("cuts the days where the rows run out, and leaves out the days after that", () => {
    expect(rowsIn([10, 15, 40, 8], 30)).toEqual([10, 15, 5, 0]);
    expect(rowsIn([10, 20, 5], 30)).toEqual([10, 20, 0]);
  });
  it("draws all of a short list", () => {
    expect(rowsIn([3, 4], 30)).toEqual([3, 4]);
    expect(rowsIn([], 30)).toEqual([]);
  });
  it("starts with enough rows to go back to where the page was", () => {
    expect(rowsFor(0, 30, 56)).toBe(30);
    expect(rowsFor(5600, 30, 56)).toBe(130);
    expect(rowsFor(-20, 30, 56)).toBe(30);
  });
});

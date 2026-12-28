import { expect, it } from "vitest";
import { whereProblem } from "./whereProblem";

it("says what to do about a missing position, and nothing when it is fine or the question was put away", () => {
  expect([whereProblem("granted", true), whereProblem("rough", true), whereProblem("ask", false), whereProblem(null, true)]).toEqual([null, null, null, null]);
  expect(whereProblem("denied", true)).toMatch(/Apps, Orbit, Permissions/);
  expect(whereProblem("denied", false)).toMatch(/browser/);
  expect(whereProblem("timeout", true)).toBe(whereProblem("unavailable", false));
  // Nothing here is shared, so nothing may talk about sharing
  for (const s of ["denied", "off", "none", "timeout"] as const) expect(whereProblem(s, true)).not.toMatch(/shar/i);
});

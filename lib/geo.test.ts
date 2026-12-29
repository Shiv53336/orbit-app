import { describe, expect, it } from "vitest";
import { fmtKm } from "./geo";

describe("fmtKm: the distance words on the plan", () => {
  it("never says 0 km: stops next to each other are under 1 km", () => {
    expect(fmtKm(0)).toBe("under 1\u00a0km");
    expect(fmtKm(0, true)).toBe("under 1\u00a0km");
  });

  it("marks a straight-line guess with ≈ and leaves a measured road distance plain", () => {
    expect(fmtKm(345)).toBe("345\u00a0km");
    expect(fmtKm(345, true)).toBe("≈\u00a0345\u00a0km");
  });
});

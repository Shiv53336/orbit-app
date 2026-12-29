import { describe, expect, it } from "vitest";
import { dayRoute, fmtKm } from "./geo";
import type { Stop } from "./types";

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

it("adds up a day of short hops in one city", () => {
  const stops = Array.from({ length: 8 }, (_, i) => ({ id: `h${i}`, time: `${String(9 + i).padStart(2, "0")}:00`, place: `Place ${i}`, note: "", done: false, coords: { lat: 45.434 + 0.003 * i, lng: 12.33 } })) as Stop[];
  const r = dayRoute(stops);
  expect(r.legs.every((l) => l?.km === 0)).toBe(true);
  expect(r.km).toBe(3);
});

import { expect, it } from "vitest";
import { nightStop, saysNoPlace } from "./nightStop";
import type { Stop } from "./types";

const s = (time: string, place: string, pinned = true): Stop => ({ id: place, time, place, note: "", coords: pinned ? { lat: 16, lng: 78 } : null });

it("is where the group sleeps, not the last thing they do", () => {
  expect(nightStop({ stops: [s("09:00", "Temple"), s("14:00", "Hotel Haritha, check-in"), s("20:00", "Dinner")] })?.place).toBe("Hotel Haritha, check-in");
  expect(nightStop({ stops: [s("09:00", "Pathala Ganga"), s("13:00", "Lunch")] })?.place).toBe("Pathala Ganga");
  expect(nightStop({ stops: [s("09:00", "Check out of Hotel Raj"), s("18:00", "Agra Fort")] })?.place).toBe("Agra Fort");
  expect(nightStop({ stops: [s("20:00", "Dinner")] })?.place).toBe("Dinner");
  expect(nightStop({ stops: [s("20:00", "Hotel Raj", false)] })).toBeNull();
});

it("takes the one the plan names for the night when there are two", () => {
  expect(nightStop({ stay: "Haritha Resort, Srisailam", stops: [s("12:00", "Hotel Haritha"), s("19:00", "Night stay option: Sai Lodge")] })?.place).toBe("Hotel Haritha");
});

it("knows a name that names no place", () => {
  expect(["Hotel", "Dinner", "Check-in", "Sleep early"].every(saysNoPlace)).toBe(true);
  expect(["Hotel Raj", "Srisailam"].some(saysNoPlace)).toBe(false);
});

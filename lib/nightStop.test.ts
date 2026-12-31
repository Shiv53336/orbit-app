import { expect, it } from "vitest";
import { nightStop, saysNoPlace } from "./nightStop";
import type { Stop } from "./types";

const s = (time: string, place: string, pinned = true): Stop => ({ id: place, time, place, note: "", coords: pinned ? { lat: 16, lng: 78 } : null });

it("is where the group sleeps, not the last thing they do", () => {
  expect(nightStop({ stops: [s("09:00", "Temple"), s("14:00", "Hotel Tadoba, check-in"), s("20:00", "Dinner")] })?.place).toBe("Hotel Tadoba, check-in");
  expect(nightStop({ stops: [s("09:00", "Pathala Ganga"), s("13:00", "Lunch")] })?.place).toBe("Pathala Ganga");
  expect(nightStop({ stops: [s("09:00", "Check out of Hotel Raj"), s("18:00", "Agra Fort")] })?.place).toBe("Agra Fort");
  expect(nightStop({ stops: [s("20:00", "Dinner")] })?.place).toBe("Dinner");
  expect(nightStop({ stops: [s("20:00", "Hotel Raj", false)] })).toBeNull();
});

it("sleeps in a camp in the desert, not in a concentration camp or at a refugee camp", () => {
  expect(nightStop({ stops: [s("18:00", "Desert camp"), s("20:00", "Sand dunes")] })?.place).toBe("Desert camp");
  for (const camp of ["Dachau concentration camp", "Kutupalong refugee camp"]) expect(nightStop({ stops: [s("11:00", camp), s("18:00", "Marienplatz")] })?.place).toBe("Marienplatz");
  expect(nightStop({ stops: [s("11:00", "Hotel near Dachau concentration camp"), s("18:00", "Marienplatz")] })?.place).toBe("Hotel near Dachau concentration camp");
});

it("takes the one the plan names for the night when there are two", () => {
  expect(nightStop({ stay: "Tadoba Resort, Chandrapur", stops: [s("12:00", "Hotel Tadoba"), s("19:00", "Night stay option: Sai Lodge")] })?.place).toBe("Hotel Tadoba");
});

it("knows a name that names no place", () => {
  expect(["Hotel", "Dinner", "Check-in", "Sleep early"].every(saysNoPlace)).toBe(true);
  expect(["Hotel Raj", "Chandrapur"].some(saysNoPlace)).toBe(false);
});

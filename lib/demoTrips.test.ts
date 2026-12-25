import { describe, expect, it } from "vitest";
import { isDemoTrip, removableDemoTrips } from "./demoTrips";
import type { Trip } from "./types";

const trip = (name: string, places: string[], ownerId = "me") => ({ id: name, name, ownerId, days: [{ title: "", stops: places.map((place, i) => ({ id: `s${i}`, time: "09:00", place, note: "" })) }] }) as unknown as Trip;
const DEMO = ["Check-in: BrijRama Heritage Ghat", "Sunrise Boat Ride (Assi to Manikarnika)", "Vande Bharat Express Return"];

describe("demo trips from older versions", () => {
  it("finds one, also after some of its stops were changed", () => {
    expect(isDemoTrip(trip("Varanasi Getaway", [...DEMO, "My own stop"]))).toBe(true);
  });

  it("leaves a real trip with the same name alone", () => {
    expect(isDemoTrip(trip("Varanasi Getaway", ["Assi Ghat", "Sarnath", "Vande Bharat Express Return"]))).toBe(false);
    expect(isDemoTrip(trip("Varanasi Getaway", []))).toBe(false);
  });

  it("leaves a renamed trip alone: someone has made it theirs", () => {
    expect(isDemoTrip(trip("Kashi with family", DEMO))).toBe(false);
    expect(isDemoTrip(trip("constructor", DEMO))).toBe(false);
  });

  it("offers only the trips this person owns", () => {
    const mine = trip("Varanasi Getaway", DEMO);
    expect(removableDemoTrips([mine, trip("Varanasi Getaway", DEMO, "someone")], "me")).toEqual([mine]);
  });
});

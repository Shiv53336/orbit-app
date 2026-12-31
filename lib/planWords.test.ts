import { describe, expect, it } from "vitest";
import { lastRide, leavingBy, nowAndWas, sayStop, stopIcon } from "./planWords";
import type { Stop } from "./types";

const s = (place: string, time = "09:00", x: Partial<Stop> = {}): Stop => ({ id: place, time, place, note: "", ...x });

describe("sayStop", () => {
  it("says a meal by its name and a place by its short name", () => {
    expect(sayStop("Lunch at Kashi Chat Bhandar")).toBe("lunch");
    expect(sayStop("Kachori breakfast")).toBe("breakfast");
    expect(sayStop("Sarnath, Dhamek Stupa")).toBe("Sarnath");
    expect(sayStop("Check in at BrijRama Palace")).toBe("BrijRama Palace");
  });
  it("keeps a plain name whole", () => {
    expect(sayStop("Kashi Vishwanath Temple")).toBe("Kashi Vishwanath Temple");
    expect(sayStop("Basilica of Bom Jesus in Old Goa")).toBe("Basilica of Bom Jesus in Old Goa");
  });
});

describe("leaving", () => {
  it("knows a journey from a place with the same word in it", () => {
    expect(leavingBy(s("Train home"))).toBe("train");
    expect(leavingBy(s("Evening flight to Pune"))).toBe("flight");
    expect(leavingBy(s("Boat home"))).toBe("boat");
    expect(leavingBy(s("Sunrise boat ride"))).toBeNull();
    expect(leavingBy(s("National Train Museum"))).toBeNull();
    expect(leavingBy(s("Pune airport", "09:00", { leg: { mode: "flight", at: "from" } }))).toBe("flight");
  });
  it("only counts when it is the day's last stop", () => {
    expect(lastRide([s("Kachori breakfast", "08:30"), s("Train home", "11:15")])).toMatch(/^train at 11:15/);
    expect(lastRide([s("Train to Agra", "08:30"), s("Taj Mahal", "11:15")])).toBeNull();
    expect(lastRide([])).toBeNull();
  });
});

describe("stopIcon", () => {
  it("draws what the name says", () => {
    expect(stopIcon(s("Check in at BrijRama Palace"))).toBe("bed");
    expect(stopIcon(s("Blue Lassi"))).toBe("coffee");
    expect(stopIcon(s("Train home"))).toBe("navigate");
    expect(stopIcon(s("Trek to Namche Bazaar"))).toBe("flag");
    expect(stopIcon(s("Kashi Vishwanath Temple"))).toBe("pin");
    // A bed for the camp one sleeps in, never for a concentration camp
    expect([stopIcon(s("Desert camp")), stopIcon(s("Dachau concentration camp")), stopIcon(s("Train to Dachau concentration camp"))]).toEqual(["bed", "pin", "navigate"]);
    expect(stopIcon(s("काशी", "09:00", { placeEn: "Godowlia Market" }))).toBe("bag");
  });
});

describe("nowAndWas", () => {
  it("tells the new time from the old one in words", () => {
    expect(`Pushkar Lake${nowAndWas("12:00 PM", "11:30 AM")}`).toBe("Pushkar Lake, now 12:00 PM, was 11:30 AM");
  });
});

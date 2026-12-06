import { describe, expect, it } from "vitest";
import { codeFromInput, parseHash, routeHash } from "./router";
import { isValidUpi, upiPayUrl } from "./upi";

describe("routes", () => {
  it("parses invite links, case-insensitively", () => {
    expect(parseHash("#join-ORB-HIM42")).toEqual({ name: "join", code: "ORB-HIM42" });
    expect(parseHash("#join-orb-him42")).toEqual({ name: "join", code: "ORB-HIM42" });
    expect(routeHash({ name: "join", code: "ORB-HIM42" })).toBe("#join-ORB-HIM42");
  });
  it("keeps trip and hub routes", () => {
    expect(parseHash("#trip-abc123-photos")).toEqual({ name: "trip", tripId: "abc123", tab: "photos" });
    expect(parseHash("")).toEqual({ name: "hub" });
  });
  it("sends old Polls links to the To-do tab", () => {
    expect(parseHash("#trip-abc123-polls")).toEqual({ name: "trip", tripId: "abc123", tab: "todo" });
    expect(routeHash({ name: "trip", tripId: "abc123", tab: "todo" })).toBe("#trip-abc123-todo");
  });

  it("opens the itinerary by default, including old -dashboard links", () => {
    expect(parseHash("#trip-abc123")).toEqual({ name: "trip", tripId: "abc123", tab: "itinerary" });
    expect(parseHash("#trip-abc123-dashboard")).toEqual({ name: "trip", tripId: "abc123", tab: "itinerary" });
    expect(routeHash({ name: "trip", tripId: "abc123", tab: "itinerary" })).toBe("#trip-abc123");
  });
  it("pulls the code out of a pasted invite link", () => {
    expect(codeFromInput("https://orbit.example/#join-orb-him42")).toBe("ORB-HIM42");
    expect(codeFromInput("Join my orbit on Orbit: https://x.app/#join-ORB-VRN84 ✈️")).toBe("ORB-VRN84");
    expect(codeFromInput(" orb-goa7k ")).toBe("ORB-GOA7K");
    expect(codeFromInput("goa7k")).toBe("ORB-GOA7K");
  });
});

describe("UPI", () => {
  it("validates VPAs", () => {
    expect(isValidUpi("shiv@okhdfcbank")).toBe(true);
    expect(isValidUpi("9876543210@ybl")).toBe(true);
    expect(isValidUpi(" Shiv.G@okicici ")).toBe(true);
    expect(isValidUpi("shiv")).toBe(false);
    expect(isValidUpi("shiv@")).toBe(false);
    expect(isValidUpi("@ybl")).toBe(false);
  });
  it("builds a pay link with rupee amount", () => {
    expect(upiPayUrl({ upiId: "Shiv@OKHDFCBANK", name: "Shiv G", amountPaise: 1340000, note: "Orbit: Himachal" })).toBe(
      "upi://pay?pa=shiv%40okhdfcbank&pn=Shiv%20G&am=13400.00&cu=INR&tn=Orbit%3A%20Himachal",
    );
  });
});

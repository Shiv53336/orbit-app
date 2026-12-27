import { describe, expect, it } from "vitest";
import { backTarget, codeFromInput, codeFromLink, inviteLink, inviteMessage, parseHash, routeHash } from "./router";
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
  it("shares invites as a public link, also from the Android app", () => {
    expect(inviteLink("ORB-TIRPFT6")).toBe("https://orbit-7ae96.web.app/join/ORB-TIRPFT6");
    const msg = inviteMessage("Tirth Yatra", "ORB-TIRPFT6", inviteLink("ORB-TIRPFT6"));
    // The link sits on its own line so WhatsApp makes it tappable
    expect(msg.split("\n")).toContain("https://orbit-7ae96.web.app/join/ORB-TIRPFT6");
    expect(msg).toContain("Invite code: ORB-TIRPFT6");
    expect(codeFromInput(msg)).toBe("ORB-TIRPFT6");
  });
  it("names the agency in a client trip's invite", () => {
    const link = inviteLink("ORB-NOR6R2X");
    const msg = inviteMessage("Northern Tanzania Safari", "ORB-NOR6R2X", link, "Tembo Trails Safaris Ltd");
    expect(msg.split("\n")[0]).toBe("Tembo Trails Safaris Ltd invites you to “Northern Tanzania Safari” on Orbit, where your plan, tickets and updates for the trip are:");
    expect(msg.split("\n")).toContain(link);
    expect(codeFromInput(msg)).toBe("ORB-NOR6R2X");
    // A trip among friends reads as before
    expect(inviteMessage("Goa", "ORB-GOA7K2M", "L", null)).toBe("Join our private trip circle “Goa” on Orbit:\nL\n\nInvite code: ORB-GOA7K2M");
  });
  it("reads the code from links that open the app", () => {
    expect(codeFromLink("https://orbit-7ae96.web.app/join/ORB-TIRPFT6")).toBe("ORB-TIRPFT6");
    expect(codeFromLink("https://orbit-7ae96.web.app/join/orb-tirpft6?utm=wa")).toBe("ORB-TIRPFT6");
    expect(codeFromLink("com.minionlabs.orbit://join/ORB-TIRPFT6")).toBe("ORB-TIRPFT6");
    expect(codeFromLink("https://orbit.example/#join-ORB-HIM42")).toBe("ORB-HIM42");
    expect(codeFromLink("https://orbit-7ae96.web.app/privacy")).toBeNull();
    expect(codeFromLink("https://orbit-7ae96.web.app/join/")).toBeNull();
  });
  it("steps Back from a tab to the Plan, then Home, then out of the app", () => {
    expect(backTarget(parseHash("#trip-abc123-expenses"))).toEqual({ name: "trip", tripId: "abc123", tab: "itinerary" });
    expect(backTarget(parseHash("#trip-abc123"))).toEqual({ name: "hub" });
    expect(backTarget(parseHash("#join-ORB-HIM42"))).toEqual({ name: "hub" });
    expect(backTarget(parseHash("#orbits"))).toBe("exit");
    expect(backTarget(parseHash(""))).toBe("exit");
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

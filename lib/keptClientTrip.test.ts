import { describe, expect, it } from "vitest";
import { forgetClientTrip, goOn, hasClientWork, keepClientTrip, keptClientTrip, type ClientTripInMaking } from "../components/agency/newtrip/kept";
import type { Trip } from "./types";

const empty: ClientTripInMaking = { step: "plan", plan: null, name: "", own: false, startDate: null, unsure: false, days: 3, names: "", seats: "", currency: "INR", price: "", payBy: "", pasted: "", stops: [], keepPdf: true, touched: false };
const trip = (id: string, name = id) => ({ id, name, days: [] }) as unknown as Trip;

describe("a half made client trip", () => {
  it("is kept for the person who was making it, until it is made", () => {
    const t = { ...empty, name: "Kerala backwaters", own: true };
    keepClientTrip("a", t);
    expect([keptClientTrip("a"), keptClientTrip("b")]).toEqual([t, undefined]);
    forgetClientTrip("a");
    expect(keptClientTrip("a")).toBeUndefined();
  });
  it("is worth keeping once something was filled in, not for opening the page", () => {
    expect(hasClientWork(empty)).toBe(false);
    expect(hasClientWork({ ...empty, plan: { src: "blank" } })).toBe(false);
    expect(hasClientWork({ ...empty, name: "Kerala", own: true })).toBe(true);
    expect(hasClientWork({ ...empty, names: "Asha" })).toBe(true);
    expect(hasClientWork({ ...empty, touched: true })).toBe(true);
    // Opened to copy this trip: that alone is no work, another one picked by hand is
    const copy = { ...empty, name: "Goa", plan: { src: "copy" as const, trip: trip("goa") } };
    expect([hasClientWork(copy, "goa"), hasClientWork(copy)]).toEqual([false, true]);
  });
  it("goes on where it was, but asks again for a day that has gone", () => {
    const t: ClientTripInMaking = { ...empty, step: "who", startDate: "2027-01-05", plan: { src: "blank" } };
    expect(goOn(t, "2027-01-05", [])).toEqual(t);
    expect(goOn(t, "2027-01-06", [])).toMatchObject({ step: "when", startDate: null });
    // Without dates there is no day to ask for
    expect(goOn({ ...t, startDate: null, unsure: true }, "2027-01-06", []).step).toBe("who");
  });
  it("copies the earlier trip as it is now", () => {
    const t: ClientTripInMaking = { ...empty, plan: { src: "copy", trip: trip("goa", "Goa") } };
    expect(goOn(t, "2027-01-05", [trip("goa", "Goa and Hampi")]).plan).toMatchObject({ trip: { name: "Goa and Hampi" } });
    expect(goOn(t, "2027-01-05", []).plan).toMatchObject({ trip: { name: "Goa" } });
  });
});

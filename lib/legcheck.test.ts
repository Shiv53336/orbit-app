import { describe, expect, it } from "vitest";
import { dayRoute, legBetween, legLooksWrong } from "./geo";
import type { Stop } from "./types";

const stop = (id: string, time: string, lat: number, lng: number, place = id): Stop => ({ id, time, place, note: "", coords: { lat, lng } });

describe("leg sanity check", () => {
  const hyd = stop("hyd", "04:00", 17.385, 78.4867, "Leave Hyderabad");
  const mannanurKerala = stop("mn", "06:45", 10.77, 76.42, "Mannanur checkpost"); // wrong pin
  const mannanurTs = stop("mn", "06:45", 16.36, 78.71, "Mannanur checkpost");
  const srisailam = stop("ss", "09:15", 16.0733, 78.8684, "Srisailam");

  it("flags a hop that can't be driven in the time between the stops", () => {
    expect(legBetween(hyd, mannanurKerala)?.suspect).toBe(true);
    expect(legBetween(hyd, mannanurTs)?.suspect).toBeUndefined();
  });

  it("leaves flagged hops out of the day's km", () => {
    const bad = dayRoute([hyd, mannanurKerala, srisailam]);
    expect(bad.suspect).toBe(2);
    expect(bad.km).toBe(0);
    const good = dayRoute([hyd, mannanurTs, srisailam]);
    expect(good.suspect).toBe(0);
    expect(good.km).toBeGreaterThan(150);
    expect(good.km).toBeLessThan(250);
  });

  it("doesn't flag flights or trains, or a typed leg", () => {
    expect(legLooksWrong({ ...hyd, place: "Fly to Delhi" }, srisailam, 1200)).toBe(false);
    expect(legBetween({ ...hyd, legOverride: { km: 900, minutes: 60 } }, mannanurKerala)?.suspect).toBeUndefined();
  });

  it("without times, only a very long hop is flagged", () => {
    expect(legLooksWrong({ ...hyd, time: "" }, { ...srisailam, time: "" }, 300)).toBe(false);
    expect(legLooksWrong({ ...hyd, time: "" }, { ...srisailam, time: "" }, 900)).toBe(true);
    // Times the import guessed sit an hour apart whatever the distance: a real 197 km drive is not a wrong pin
    const guessed = { chips: [{ text: "⏱️ Time estimated", tone: "amber" as const }] };
    expect(legLooksWrong({ ...hyd, time: "09:00" }, { ...srisailam, time: "10:00" }, 197)).toBe(true);
    expect(legLooksWrong({ ...hyd, time: "09:00" }, { ...srisailam, time: "10:00", ...guessed }, 197)).toBe(false);
    expect(legLooksWrong({ ...hyd, time: "09:00", ...guessed }, { ...srisailam, time: "10:00" }, 197)).toBe(false);
    expect(legLooksWrong({ ...hyd, time: "09:00", chips: [{ text: "⏱️ No time in the plan", tone: "amber" as const }] }, { ...srisailam, time: "10:00" }, 197)).toBe(false);
    // Still caught by distance alone when the pin is plainly wrong
    expect(legLooksWrong({ ...hyd, time: "09:00", ...guessed }, { ...srisailam, time: "10:00", ...guessed }, 900)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { MODE_META, TRANSPORT_MODES } from "../import/draft";
import type { Stop } from "../types";
import { legKind, legKindOfMode } from "./kinds";
import { isRouted } from "./types";

const stop = (place: string, chips: string[] = []): Stop => ({ id: place, time: "09:00", place, note: "", chips: chips.map((text) => ({ text, tone: "slate" as const })) });

describe("leg kind from the app's travel words", () => {
  it("maps every import mode", () => {
    const got = Object.fromEntries(TRANSPORT_MODES.map((m) => [m, legKindOfMode(m)]));
    expect(got).toEqual({ flight: "flight", train: "train", bus: "drive", car: "drive", cab: "drive", boat: "boat", walk: "walk", stop: null });
  });

  it("maps the chip import writes for each mode", () => {
    for (const m of TRANSPORT_MODES) expect([m, legKindOfMode(`${MODE_META[m].icon} ${MODE_META[m].label}`)]).toEqual([m, legKindOfMode(m)]);
  });

  it("maps the words people type as chips", () => {
    const cases: [string, string | null][] = [
      ["Walk", "walk"],
      ["On foot", "walk"],
      ["Trek", "hike"],
      ["🥾 Trekking", "hike"],
      ["By cab", "drive"],
      ["Auto-rickshaw", "drive"],
      ["Scooter", "drive"],
      ["Cycle", "cycle"],
      ["Ferry", "boat"],
      ["Boats", "boat"],
      ["Plane", "flight"],
      ["Trains", "train"],
      ["Dress code", null],
      ["Gate closes 5 PM", null],
      ["", null],
    ];
    for (const [word, kind] of cases) expect([word, legKindOfMode(word)]).toEqual([word, kind]);
  });

  it("reads a leg the way lib/travel.ts does, and tells a trek from a walk", () => {
    expect(legKind(stop("Hotel"), stop("Amber Fort"))).toBe("drive");
    expect(legKind(stop("Kathmandu airport"), stop("Fly to Lukla"))).toBe("flight");
    expect(legKind(stop("Lukla"), stop("Trek to Phakding"))).toBe("hike");
    expect(legKind(stop("Hotel"), stop("Walk to the ghats"))).toBe("walk");
    expect(legKind(stop("Phakding", ["Trek"]), stop("Namche Bazaar"))).toBe("hike");
    expect(legKind(stop("Hawa Mahal", ["🥾 Walk"]), stop("City Palace"))).toBe("walk");
    expect(legKind(stop("Delhi", ["🚆 Train"]), stop("Agra"))).toBe("train");
    expect(legKind(stop("Jetty", ["Ferry"]), stop("Elephanta"))).toBe("boat");
    expect(legKind(stop("Delhi", ["🚌 Bus"]), stop("Jaipur"))).toBe("drive");
  });

  it("knows which kinds go to a route server", () => {
    expect((["drive", "walk", "hike", "cycle"] as const).every(isRouted)).toBe(true);
    expect((["flight", "train", "boat"] as const).some(isRouted)).toBe(false);
  });
});

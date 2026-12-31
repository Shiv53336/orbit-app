import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comesIn, handOver, hasSpare, leavePicture, SPARE_MS, takePicture, type Drawn } from "./keptPicture";

/** An image; `on`: it stands on the page */
const image = (over: Partial<{ complete: boolean; naturalWidth: number; on: boolean }> = {}) => {
  const img = { complete: true, naturalWidth: 1600, on: true, removed: 0, ...over };
  return Object.defineProperties(img, { isConnected: { get: () => img.on }, remove: { value: () => void img.removed++ } }) as typeof img & Drawn;
};

describe("a picture that the next screen has too", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });
  it("is there for it once its own screen has gone, for one place only", async () => {
    const img = image();
    leavePicture("/art/lake.jpg", img);
    // Still on the page: it is not pulled out from under anybody
    expect(takePicture("/art/lake.jpg")).toBeNull();
    img.on = false;
    expect(takePicture("/art/fort.jpg")).toBeNull();
    expect(takePicture("/art/lake.jpg")).toBe(img);
    expect(takePicture("/art/lake.jpg")).toBeNull();
  });
  it("lets go of the screen it stood in, and of the picture a little later", async () => {
    const [gone, used] = [image(), image()];
    leavePicture("/art/a.jpg", gone);
    leavePicture("/art/b.jpg", used);
    gone.on = false;
    await Promise.resolve();
    expect([gone.removed, used.removed]).toEqual([1, 0]);
    vi.advanceTimersByTime(SPARE_MS);
    expect(hasSpare("/art/a.jpg")).toBe(false);
  });
  it("is only one that was drawn", () => {
    leavePicture("/art/c.jpg", image({ complete: false }));
    leavePicture("/art/d.jpg", image({ naturalWidth: 0 }));
    expect([hasSpare("/art/c.jpg"), hasSpare("/art/d.jpg")]).toEqual([false, false]);
  });
});

describe("how a picture comes in", () => {
  const late = { drawn: false, stood: false, eager: true, seen: false, reduced: false };
  it("fades in only the first time it is ever seen, and never with less motion", () => {
    expect(comesIn(late)).toBe("fade");
    expect(comesIn({ ...late, seen: true })).toBe("plain");
    expect(comesIn({ ...late, reduced: true })).toBe("plain");
    expect(comesIn({ ...late, eager: false })).toBe("plain");
    expect(comesIn({ ...late, drawn: true })).toBe("plain");
  });
  it("keeps the one from the screen before in view until it is here", () => {
    expect(comesIn({ ...late, stood: true })).toBe("keep");
    expect(comesIn({ ...late, stood: true, seen: true, reduced: true })).toBe("keep");
  });
});

describe("a page on its way out", () => {
  it("keeps its own drawn pictures, not copies that have to load", () => {
    const [own, unloaded, elsewhere] = [image({ on: false }), image({ on: false, complete: false }), image()];
    const [a, b, c] = [{ replaceWith: vi.fn() }, { replaceWith: vi.fn() }, { replaceWith: vi.fn() }];
    handOver([
      [own, a],
      [unloaded, b],
      [elsewhere, c],
    ]);
    expect(a.replaceWith).toHaveBeenCalledWith(own);
    expect(b.replaceWith).not.toHaveBeenCalled();
    expect(c.replaceWith).not.toHaveBeenCalled();
  });
});

describe("the picture over a trip's tabs", () => {
  it("belongs to the trip and not to the page that is made anew for each tab", () => {
    const screen = readFileSync("components/trip/TripScreen.tsx", "utf8");
    const at = (what: string) => screen.indexOf(what);
    expect(at("<KeptPicture")).toBeGreaterThan(0);
    expect(at("<KeptPicture")).toBeLessThan(at("key={shown}"));
    expect(at("</KeptPicture>")).toBeGreaterThan(at("<VaultTab />"));
    // Every tab's top is a TripHeader, and that brings no picture of its own
    const header = readFileSync("components/trip/parts.tsx", "utf8");
    expect(header).toContain("<PlaceHero small tripId={trip.id}>");
    for (const tab of ["ItineraryTab", "TodoTab", "PhotosTab", "ExpensesTab", "VaultTab"]) expect(readFileSync(`components/trip/${tab}.tsx`, "utf8")).toContain("<TripHeader");
    expect(readFileSync("components/agency/ManageTab.tsx", "utf8")).toContain("<TripHeader");
  });
});

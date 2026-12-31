import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The declarations of every rule for exactly this selector */
const rule = (css: string, selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim() === selector)
    .map((m) => m[2])
    .join("\n");

describe("a trip's Plan while it scrolls", () => {
  const css = readFileSync("components/trip/plan.css", "utf8");
  it("keeps the map's own layers under Days, Map, Notes and the bar", () => {
    const layer = (selector: string) => Number(/z-index: (\d+)/.exec(rule(css, selector))?.[1]);
    // The stop's card stands high within the map, higher than the pinned switch
    expect(layer(".pl-mc")).toBeGreaterThan(layer(".pl-tabs"));
    // so the page they are on has to hold its layers together, and has none of its own
    expect(rule(css, ".pl-page")).toContain("isolation: isolate");
    expect(layer(".pl-page")).toBeNaN();
  });
});

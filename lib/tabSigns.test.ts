import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TabKey } from "@/lib/types";
import { TabSign } from "@/components/trip/TabSign";

const TABS: TabKey[] = ["manage", "itinerary", "todo", "photos", "expenses", "vault"];
const css = readFileSync("components/paper/paper.css", "utf8");
const draw = (tab: TabKey, open: boolean, drawn: boolean) => renderToStaticMarkup(createElement(TabSign, { tab, open, draw: drawn }));
/** The movements of paper.css: part, how long, how late */
const moves = [...css.matchAll(/\.tb-draw \.tb-([\w-]+) \{ animation: (tb-\w+) (\d+)ms [\w-]+ (\d+)ms both; \}/g)].map((m) => ({ part: m[1], name: m[2], end: +m[3] + +m[4] }));

describe("the tabs' signs", () => {
  it("gives every tab a sign, gold only on the open one, moving only for a tap", () => {
    for (const tab of TABS) {
      expect(draw(tab, false, false)).toMatch(/<path/);
      expect(draw(tab, false, false)).not.toMatch(/tb-open|tb-draw/);
      expect(draw(tab, true, false)).toMatch(/tb-open/);
      expect(draw(tab, true, false)).not.toMatch(/tb-draw/);
      expect(draw(tab, true, true)).toMatch(/tb-draw/);
    }
  });

  it("moves each tab in its own way, and keeps the Vault still", () => {
    const own = TABS.map((tab) => moves.filter((m) => draw(tab, true, true).includes(`tb-${m.part}"`)).map((m) => m.part).join());
    expect(own.pop()).toBe("");
    expect(own.every(Boolean)).toBe(true);
    expect(new Set(own).size).toBe(own.length);
  });

  it("is over in 0.7 seconds, with every movement it names written down", () => {
    expect(moves.length).toBe(11);
    for (const m of moves) {
      expect(m.end).toBeLessThanOrEqual(700);
      expect(css).toContain(`@keyframes ${m.name} {`);
    }
  });

  it("keeps the sign that was tapped in place: only the gold, the calendar's tick and the hills in the frame are drawn in", () => {
    const drawnIn = moves.filter((m) => /opacity: 0;|stroke-dashoffset: 1/.test(css.split(`@keyframes ${m.name} {`)[1].split("\n}")[0])).map((m) => m.part);
    expect(drawnIn.sort()).toEqual(["coin", "day", "hills", "tick"]);
  });

  it("stands still with Reduce Motion on", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.tb-draw \* \{\s*animation: none !important;/);
  });
});

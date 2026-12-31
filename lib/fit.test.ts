import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { measured, roomFor } from "./fit";

/** A box as the browser treats it with less motion on: a new size can be read at once only while it is measured */
function box(words: number, room: number) {
  let wanted = 1;
  let shown = 1;
  let measuring = false;
  const read = () => {
    if (measuring) shown = wanted;
    return shown;
  };
  const el = {
    setAttribute: () => void (measuring = true),
    removeAttribute: () => void (measuring = false),
    get offsetWidth() {
      return words * read();
    },
  };
  const fit = () => {
    wanted = 1;
    wanted = Math.min(1, room / el.offsetWidth);
  };
  return { el, fit, shown: () => shown };
}

describe("text sized by measuring it", () => {
  it("keeps its fit when it is measured again, also with less motion on", () => {
    const b = box(400, 200);
    for (let i = 0; i < 3; i++) {
      measured(b.el, b.fit);
      expect(b.shown()).toBe(0.5);
    }
  });

  it("goes back to taking its time when measuring fails", () => {
    let on = false;
    const el = { setAttribute: () => void (on = true), removeAttribute: () => void (on = false), offsetWidth: 1 };
    expect(() =>
      measured(el, () => {
        throw new Error("gone");
      }),
    ).toThrow();
    expect(on).toBe(false);
  });

  it("has the style that makes a measured box change at once", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const at = css.search(/\[data-measure\],\s*\[data-measure\] \*\s*\{\s*transition: none !important;/);
    expect(at).toBeGreaterThan(css.indexOf("transition-duration: 0.01ms !important"));
  });
});

describe("two amounts side by side", () => {
  it("gives the longer one more of the width", () => {
    // 320 wide: 216px for both. "You're owed" is 84 wide, and "₹70,54,673.77" had 114
    const [owe, owed] = [roomFor("₹70,54,673.77"), roomFor("₹0")];
    expect((216 * owe) / (owe + owed)).toBeGreaterThan(125);
    expect((216 * owed) / (owe + owed)).toBeGreaterThan(84);
  });

  it("keeps two short ones, and two very long ones, in equal halves", () => {
    expect(roomFor("₹0")).toBe(roomFor("₹1,20,450"));
    expect(roomFor("Rp 12,34,567.89")).toBe(roomFor("₹9,87,65,432.60"));
  });
});

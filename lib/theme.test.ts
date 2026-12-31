import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chipParts, DAY_COLORS, DAY_COLORS_DARK, dayColor, expenseCategoryLabel, MEMBER_HEX, vaultCategoryLabel } from "./theme";

/** WCAG contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("the shared colours", () => {
  const css = ["app/globals.css", "components/paper/paper.css"].map((f) => readFileSync(f, "utf8")).join("\n");
  /** A colour as the light theme has it, or as the dark one does */
  const token = (name: string, dark: boolean) => {
    const all = [...css.matchAll(new RegExp(`(?:^|\\n)(@theme|:root|\\.dark) \\{([^]*?)\\n\\}`, "g"))].filter((m) => (m[1] === ".dark") === dark);
    return all.map((m) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(m[2])?.[1]).find(Boolean) ?? "missing";
  };

  it("read on what they stand on, in light and dark (4.5:1)", () => {
    for (const dark of [false, true]) {
      const pairs = [["color-danger", "color-card"], ["color-danger", "color-warmbg"], ["color-danger", "color-well"], ["pp-wait-ink", "pp-wait"], ["pp-tint-ink", "pp-tint"], ["color-muted", "pp-tint"], ["color-gold-800", "color-gold-50"], ["color-muted", "color-gold-50"]];
      for (const [ink, ground] of pairs) expect(contrast(token(ink, dark), token(ground, dark)), `${ink} on ${ground}${dark ? ", dark" : ""}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast("#ffffff", token("color-danger-solid", false))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("day colours", () => {
  it("every day colour reads with white text (4.5:1)", () => {
    for (const c of DAY_COLORS) expect(contrast(c, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    for (const c of DAY_COLORS_DARK) expect(contrast(c, "#0b1220")).toBeGreaterThanOrEqual(6);
    expect(DAY_COLORS_DARK).toHaveLength(DAY_COLORS.length);
  });

  it("so does every person's colour", () => {
    for (const [name, c] of Object.entries(MEMBER_HEX)) expect(contrast(c, "#ffffff"), name).toBeGreaterThanOrEqual(4.5);
  });

  it("wraps after the last colour", () => {
    expect(dayColor(1)).toBe(DAY_COLORS[0]);
    expect(dayColor(DAY_COLORS.length + 1)).toBe(DAY_COLORS[0]);
  });
});

describe("chipParts", () => {
  it("turns the common leading emoji into line icons", () => {
    expect(chipParts("🎟️ ₹300 Ticket")).toEqual({ icon: "ticket", label: "₹300 Ticket" });
    expect(chipParts("🎟 ₹50 / ₹200")).toEqual({ icon: "ticket", label: "₹50 / ₹200" });
    expect(chipParts("👔 Strict Dress Code")).toEqual({ icon: "shirt", label: "Strict Dress Code" });
    expect(chipParts("📵 No Phones (Locker)")).toEqual({ icon: "phoneOff", label: "No Phones (Locker)" });
    expect(chipParts("🏨 Night Stay")).toEqual({ icon: "bed", label: "Night Stay" });
    expect(chipParts("⏰ Closes 9:00 AM")).toEqual({ icon: "clock", label: "Closes 9:00 AM" });
  });

  it("leaves other text as it is", () => {
    expect(chipParts("🌲 Gate opens 6 AM")).toEqual({ icon: null, label: "🌲 Gate opens 6 AM" });
    // Every way to travel an import writes (lib/import/draft.ts MODE_META)
    expect(["✈️ Flight", "🚆 Train", "🚌 Bus", "🚕 Cab", "🚤 Boat", "🥾 Walk"].map((t) => chipParts(t).icon)).toEqual(["plane", "train", "bus", "car", "boat", "walk"]);
    expect(chipParts("30 km/h limit")).toEqual({ icon: null, label: "30 km/h limit" });
  });
});

describe("category names on screen", () => {
  it("use worldwide wording while the stored values stay the same", () => {
    expect(expenseCategoryLabel("Fuel & FASTag")).toBe("Fuel & tolls");
    expect(expenseCategoryLabel("Food")).toBe("Food");
    expect(vaultCategoryLabel("Tickets & Darshan")).toBe("Tickets & passes");
    expect(vaultCategoryLabel("Hotels & Stays")).toBe("Hotels & Stays");
  });
});

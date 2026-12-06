import { describe, expect, it } from "vitest";
import { sceneFor } from "./cover-scene";

const t = (name: string, titles: string[] = [], badge?: Parameters<typeof sceneFor>[0]["badge"]) => ({ name, days: titles.map((title) => ({ title, stops: [] })), badge });

describe("sceneFor", () => {
  it("reads the destination from the trip name or day titles", () => {
    expect(sceneFor(t("Goa with college gang"))).toBe("beach");
    expect(sceneFor(t("Manali road trip"))).toBe("hills");
    expect(sceneFor(t("Family trip", ["Tirumala darshan"]))).toBe("temple");
    expect(sceneFor(t("Hampi with cousins"))).toBe("ruins");
  });

  it("prefers the badge icon, and falls back to the orbit", () => {
    expect(sceneFor(t("Goa", [], { kind: "icon", icon: "mountain", color: "indigo" }))).toBe("hills");
    expect(sceneFor(t("Weekend plan"))).toBe("orbit");
  });
});

import { describe, expect, it } from "vitest";
import { chosenScene, sceneFor } from "./cover-scene";

type Trip = Parameters<typeof sceneFor>[0];
const t = (name: string, titles: string[] = [], more: Partial<Trip> = {}): Trip => ({ name, days: titles.map((title) => ({ title, stops: [] })), ...more });
const place = (id: string, name: string, fromDay: number, toDay: number) => ({ id, name, fromDay, toDay });

describe("sceneFor: the drawing of a trip", () => {
  it("reads the place from the trip's name or its days", () => {
    expect(sceneFor(t("Goa with college gang"))).toBe("coast");
    expect(sceneFor(t("Manali road trip"))).toBe("snow");
    expect(sceneFor(t("Family trip", ["Tirumala darshan"]))).toBe("temple");
    expect(sceneFor(t("Hampi with cousins"))).toBe("ruins");
    expect(sceneFor(t("Weekend plan"))).toBe("hills");
  });

  it("goes by the place it was made for before its name", () => {
    expect(sceneFor(t("Mum's 60th", [], { destinations: [place("a", "Varanasi", 1, 2)] }))).toBe("river");
    // A place nobody knows: the trip's own name may say more
    expect(sceneFor(t("Beach week", [], { destinations: [place("a", "Xanadu", 1, 2)] }))).toBe("coast");
  });

  it("follows the day on a trip to several places", () => {
    const trip = t("India", ["", "", "", ""], { destinations: [place("a", "Jaipur", 1, 2), place("b", "Goa", 3, 4)] });
    expect([sceneFor(trip), sceneFor(trip, 2), sceneFor(trip, 3), sceneFor(trip, 9)]).toEqual(["palace", "palace", "coast", "palace"]);
  });

  it("uses the drawing an icon picks; the compass and the camera leave the place on show", () => {
    const icon = (i: "mountain" | "compass" | "camera" | "tent" | "car") => ({ badge: { kind: "icon" as const, icon: i, color: "indigo" as const } });
    expect(sceneFor(t("Goa", [], icon("mountain")))).toBe("hills");
    expect(sceneFor(t("Goa", [], icon("compass")))).toBe("coast");
    expect(sceneFor(t("Goa", [], icon("camera")))).toBe("coast");
    expect([chosenScene(icon("tent").badge), chosenScene(icon("car").badge), chosenScene(icon("compass").badge)]).toEqual(["forest", "road", null]);
  });

  it("draws the place for a trip whose cover was once a photo from the web", () => {
    expect(sceneFor(t("Goa", [], { badge: { kind: "photo", blobKey: "badge-x", bytes: 1, credit: { text: "Photo: Jane", url: "https://example.org" } } }))).toBe("coast");
  });
});

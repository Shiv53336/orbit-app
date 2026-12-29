import { expect, it } from "vitest";
import { homeSpot, nameFrom, nearKnown } from "./pinName";

it("names what stands at a pin (STP-12)", () => {
  expect(nameFrom({ features: [{ properties: { name: "Louvre Abu Dhabi", city: "Abu Dhabi", country: "United Arab Emirates" } }] })).toBe("Louvre Abu Dhabi, Abu Dhabi, United Arab Emirates");
  expect(nameFrom({ features: [{ properties: { street: "Mall Road", city: "Shimla", state: "Himachal Pradesh", country: "India" } }] })).toBe("Mall Road, Shimla, India");
  expect(nameFrom({ features: [{ properties: { name: "Kerala", state: "Kerala", country: "India" } }] })).toBe("Kerala, India");
  expect(nameFrom({ features: [] })).toBeNull();
});

it("says how far the nearest well-known place is with no signal", () => {
  expect(nearKnown({ lat: 24.46, lng: 54.38 }, "km")).toBe("In Abu Dhabi, United Arab Emirates");
  expect(nearKnown({ lat: 24.7, lng: 54.7 }, "km")).toMatch(/^About \d+ km from Abu Dhabi/);
  expect(nearKnown({ lat: -40, lng: -120 }, "km")).toBeNull();
});

it("opens an empty map around the phone's own country, not on India (STP-2)", () => {
  expect(homeSpot("America/Toronto")?.at.lat).toBeCloseTo(43.65, 1);
  expect(homeSpot("Africa/Nairobi")?.at.lng).toBeCloseTo(36.8, 0);
  expect(homeSpot("Asia/Kolkata")).toEqual({ at: { lat: 22, lng: 78.4 }, zoom: 3.5 });
  expect(homeSpot("Pacific/Nowhere")).toBeNull();
});

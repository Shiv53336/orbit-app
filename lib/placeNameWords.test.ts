import { expect, it } from "vitest";
import { shortPlace } from "../components/trip/placeName";

it("names the place, not the way there", () => {
  expect(shortPlace("Trek to Namche Bazaar (3,440m)")).toBe("Namche Bazaar");
  expect(shortPlace("Fly to Lukla")).toBe("Lukla");
  expect(shortPlace("Leave Hyderabad")).toBe("Hyderabad");
  // a place whose own name starts with such a word keeps it
  expect(shortPlace("Trek Point Cafe")).toBe("Trek Point Cafe");
});

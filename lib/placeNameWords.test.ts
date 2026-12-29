import { expect, it } from "vitest";
import { shortPlace } from "../components/trip/placeName";

it("names the place, not the way there", () => {
  expect(shortPlace("Trek to Namche Bazaar (3,440m)")).toBe("Namche Bazaar");
  expect(shortPlace("Fly to Lukla")).toBe("Lukla");
  expect(shortPlace("Leave Nagpur")).toBe("Nagpur");
  // a place whose own name starts with such a word keeps it
  expect(shortPlace("Trek Point Cafe")).toBe("Trek Point Cafe");
});

it("keeps the word that matters", () => {
  expect(["India Gate", "Ajmeri Gate", "Golden Gate", "Church of the Holy Sepulchre"].map((n) => shortPlace(n))).toEqual(["India Gate", "Ajmeri Gate", "Golden Gate", "Church of the Holy Sepulchre"]);
  expect(shortPlace("Warora forest gate")).toBe("Warora");
  expect(shortPlace("Taj Mahal Main Gate")).toBe("Taj Mahal");
});

it("does not take a time for a name", () => {
  expect(shortPlace("9:15 Before the crowd builds")).toBe("Before the crowd builds");
  expect(shortPlace("6:30 am: Sunrise Point")).toBe("Sunrise Point");
  expect(shortPlace("24:00")).not.toBe("");
});

it("names the place a route goes to", () => {
  expect(shortPlace("Pandharpur → Kolhapur → Ratnagiri")).toBe("Ratnagiri");
  expect(shortPlace("Pune -> Varanasi")).toBe("Varanasi");
});

it("drops the time of day that is left when what is done there goes", () => {
  expect(shortPlace("Shivkeshav morning darshan")).toBe("Shivkeshav");
  expect(shortPlace("Good Morning Cafe")).toBe("Good Morning Cafe");
});

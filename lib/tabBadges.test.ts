import { describe, expect, it } from "vitest";
import { tabBadges } from "./tabBadges";

const members = [
  { id: "m1", name: "Asha Traveller" },
  { id: "m2", name: "Ravi Kumar" },
  { id: "m3", name: "Meera" },
];
const bookings = [
  { booked: false, tag: "Must" },
  { booked: false, tag: "Must" },
  { booked: true, tag: "Must" },
  { booked: false, tag: "Optional" },
] as never;

describe("tab badges: one 'needs you' signal per tab", () => {
  it("counts only bookings to make, on To-do", () => {
    const b = tabBadges({ meMemberId: "m1", members, photos: [], bookings });
    expect(b.todo).toEqual({ count: 2, say: "2 bookings to make" });
    expect(b.photos).toBeNull();
  });

  it("puts a dot on Photos only for someone else's photos without a day", () => {
    const mine = [{ day: null, uploaderMemberId: "m1" }, { day: 2, uploaderMemberId: "m2" }];
    expect(tabBadges({ meMemberId: "m1", members, photos: mine, bookings: [] }).photos).toBeNull();
    const ravis = [...mine, { day: null, uploaderMemberId: "m2" }, { day: null, uploaderMemberId: "m2" }];
    expect(tabBadges({ meMemberId: "m1", members, photos: ravis, bookings: [] }).photos).toEqual({ dot: true, say: "Ravi's photos need a day" });
    const two = [...ravis, { day: null, uploaderMemberId: "m3" }];
    expect(tabBadges({ meMemberId: "m1", members, photos: two, bookings: [] }).photos?.say).toBe("Photos from others need a day");
  });

  it("never shows more than one number on the bar", () => {
    const b = tabBadges({ meMemberId: "m1", members, photos: [{ day: null, uploaderMemberId: "m2" }], bookings });
    expect([b.todo, b.photos].filter((x) => x?.count).length).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import type { Member } from "../types";
import { doneByLeaving, labelFor, seatOrder, shortNames } from "./seats";

const p = (id: string, name: string): Member => ({ id, name, color: "sky", userId: null, role: "member" });

describe("names under the faces", () => {
  it("first names, and a letter more only where two are the same", () => {
    const names = shortNames([p("1", "Asha Joshi"), p("2", "Asha Kale"), p("3", "Ravi Nair"), p("4", "Dr. Henry Whitfield")]);
    expect([...names.values()]).toEqual(["Asha J", "Asha K", "Ravi", "Henry"]);
  });
  it("the whole name when that is still not enough", () => {
    const names = shortNames([p("1", "Asha Joshi"), p("2", "Asha Jain"), p("3", "Asha")]);
    expect([...names.values()]).toEqual(["Asha Joshi", "Asha Jain", "Asha"]);
  });
});

it("seats room mates together, then everyone without a room", () => {
  const people = [p("a", "A"), p("b", "B"), p("c", "C"), p("d", "D")];
  const stays = [
    {
      id: "s",
      hotel: "",
      when: "",
      rooms: [
        { id: "1", no: "", kind: "", members: ["d", "b", "gone"] },
        { id: "2", no: "", kind: "", members: ["c"] },
      ],
    },
  ];
  expect(seatOrder({ stays }, people).map((m) => m.id)).toEqual(["d", "b", "c", "a"]);
  expect(seatOrder({}, people)).toEqual(people);
});

it("Let's go ticks off a ride or a stop the group is at, not one still ahead", () => {
  expect(doneByLeaving({ place: "Bus up to Tirumala" }, false)).toBe(true);
  expect(doneByLeaving({ place: "Lunch at the temple hall" }, false)).toBe(false);
  expect(doneByLeaving({ place: "Lunch at the temple hall" }, true)).toBe(true);
  expect(doneByLeaving({ place: "Abfahrt", placeEn: "Departure" }, false)).toBe(true);
});

it("names a count after its stop, cut between words", () => {
  expect(labelFor("Bus up to Tirumala", 40)).toBe("Bus up to Tirumala");
  expect(labelFor("Chandrapur Temple, main gate by the river and the market", 40)).toBe("Chandrapur Temple");
  expect(labelFor("Bus up to Tirumala Venkateswara Temple by the second ghat road", 40)).toBe("Bus up to Tirumala Venkateswara Temple");
  expect(labelFor("x".repeat(60), 40)).toHaveLength(40);
});

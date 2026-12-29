import { describe, expect, it } from "vitest";
import type { Member, Trip } from "../types";
import { shortNames, twinNotes } from "./twins";

const m = (id: string, name: string): Member => ({ id, name, color: "indigo", userId: null, role: "member" });
const rec = (phone: string) => ({ phone, food: "", emergency: "", idReceived: false });
const members = [m("a", "Asha Patil"), m("b", "Ravi Shah"), m("c", "asha  PATIL"), m("d", "Mrs. Asha Patil"), m("e", "Asha Kale")];
const trip = { members, people: { a: rec("+91 98220 10037"), c: rec("+91 98220 10074") } } as unknown as Trip;

describe("two people with the same name", () => {
  it("are told apart by the end of their number, or by their place on the list", () => {
    expect([...twinNotes(trip)]).toEqual([
      ["a", "number ends 0037"],
      ["c", "number ends 0074"],
      ["d", "3rd on the list"],
    ]);
  });
  it("the same number for both does not tell them apart", () => {
    const both = { ...trip, members: [members[0], members[2]], people: { a: rec("9822010037"), c: rec("9822010037") } };
    expect([...twinNotes(both).values()]).toEqual(["1st on the list", "2nd on the list"]);
  });
});

it("small faces show a first name, and more only when it is needed", () => {
  const short = shortNames(members, twinNotes(trip));
  expect(short.get("b")).toBe("Ravi");
  expect(short.get("e")).toBe("Asha K");
  expect(short.get("a")).toBe("Asha 0037");
  expect(short.get("d")).toBe("Asha 3rd");
  expect(shortNames([m("w", "Wan Nur Aisyah")], new Map()).get("w")).toBe("Wan Nur Aisyah");
});

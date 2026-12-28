import { describe, expect, it } from "vitest";
import type { Member, TripDoc } from "./types";
import { papersOf, papersRow, seenAs, signWords } from "./travellerView";

const doc = (category: TripDoc["category"], over: Partial<TripDoc> = {}) => ({ category, visibility: "shared", forMemberId: null, file: null, ...over }) as TripDoc;
const T = "Tickets & Darshan";

describe("a traveller's papers", () => {
  it("are the ones for everyone and their own, never someone else's", () => {
    const all = [doc(T), doc(T, { forMemberId: "m1" }), doc(T, { forMemberId: "m2" }), doc("Personal IDs", { visibility: "private" })];
    expect(papersOf(all, "m1", true)).toHaveLength(3);
    // The agency looking as this traveller: its own private papers are not theirs
    expect(papersOf(all, "m1", false)).toHaveLength(2);
  });

  it("counts a ticket that has only a number and no file", () => {
    expect(papersRow([doc(T, { code: "8412 556 203" })], "Shree Yatra", true)).toEqual({ title: "1 ticket", text: "In your Vault", open: true });
  });

  it("says who will add them only while there is no ticket, and what else is there", () => {
    expect(papersRow([], "Shree Yatra", true)).toEqual({ title: "Tickets", text: "Shree Yatra will add them here", open: false });
    expect(papersRow([doc("Hotels & Stays")], "Shree Yatra", true)).toEqual({ title: "Tickets", text: "Shree Yatra will add them here. 1 other paper in your Vault", open: true });
    expect(papersRow([doc(T), doc(T), doc("Other")], "Shree Yatra", true)).toEqual({ title: "2 tickets", text: "And 1 other paper", open: true });
  });

  it("promises nothing once the trip is on", () => {
    expect(papersRow([], "Shree Yatra", false)).toBeNull();
    expect(papersRow([doc("Other"), doc("Other")], "Shree Yatra", false)).toEqual({ title: "2 papers", text: "In your Vault", open: true });
  });
});

describe("the form's own title in a sentence", () => {
  it("reads on when it is a form, and is left alone when it is not", () => {
    expect(signWords("Safety form")).toBe("Sign the safety form");
    expect(signWords("GOA form")).toBe("Sign the GOA form");
    expect(signWords("Terms and health")).toBe("Sign: Terms and health");
  });
});

describe("whose rows the agency looks at", () => {
  const m = (id: string, userId: string | null) => ({ id, userId }) as Member;
  it("is someone in the app, the one picked if they still are", () => {
    const all = [m("a", null), m("b", "u1"), m("c", "u2")];
    expect(seenAs(all, null)?.id).toBe("b");
    expect(seenAs(all, "c")?.id).toBe("c");
    expect(seenAs(all, "a")?.id).toBe("b");
    expect(seenAs([m("a", null)], null)).toBeNull();
  });
});

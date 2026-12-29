import { describe, expect, it } from "vitest";
import type { Member, Trip } from "./types";
import { mayDeleteDoc, mayDeletePhoto, runsTrip } from "./whose";

const m = (id: string, userId: string | null, extra: Partial<Member> = {}): Member => ({ id, name: id, color: "indigo", userId, role: userId === "owner" ? "owner" : "member", upiId: null, ...extra });
const friends = { ownerId: "owner", members: [m("m1", "owner"), m("m2", "asha"), m("m3", "ravi")] } as Pick<Trip, "ownerId" | "agency" | "members">;
const tour = { ...friends, agency: { ownerId: "agency", name: "Sahyadri", leaders: ["ravi"] } } as Pick<Trip, "ownerId" | "agency" | "members">;

describe("who may delete a document or a photo", () => {
  it("the person who added a document, and the trip's owner; not another member", () => {
    const ticket = { createdBy: "asha" };
    expect(mayDeleteDoc(friends, "asha", ticket)).toBe(true);
    expect(mayDeleteDoc(friends, "owner", ticket)).toBe(true);
    expect(mayDeleteDoc(friends, "ravi", ticket)).toBe(false);
  });

  it("on an agency trip the agency and its tour leaders can, a client can't delete another client's", () => {
    const ticket = { createdBy: "asha" };
    expect(runsTrip(tour, "agency")).toBe(true);
    expect(mayDeleteDoc(tour, "agency", ticket)).toBe(true);
    expect(mayDeleteDoc(tour, "ravi", ticket)).toBe(true);
    expect(mayDeleteDoc(tour, "kiran", ticket)).toBe(false);
  });

  it("a photo: its uploader by account, the owner, and nobody else", () => {
    const photo = { uploaderMemberId: "m2", uploaderUid: "asha" };
    expect(mayDeletePhoto(friends, "asha", photo)).toBe(true);
    expect(mayDeletePhoto(friends, "owner", photo)).toBe(true);
    expect(mayDeletePhoto(friends, "ravi", photo)).toBe(false);
  });

  it("an older photo has only the uploader's row: it still finds them, also after their row was merged", () => {
    const old = { uploaderMemberId: "m2" };
    expect(mayDeletePhoto(friends, "asha", old)).toBe(true);
    expect(mayDeletePhoto(friends, "ravi", old)).toBe(false);
    const merged = { ownerId: "owner", members: [m("m1", "owner"), m("m7", "asha", { was: ["m2"] }), m("m3", "ravi")] } as typeof friends;
    expect(mayDeletePhoto(merged, "asha", old)).toBe(true);
    // The uploader left the trip: their row has no account, so only the owner can remove it
    const left = { ownerId: "owner", members: [m("m1", "owner"), m("m2", null), m("m3", "ravi")] } as typeof friends;
    expect(mayDeletePhoto(left, "ravi", old)).toBe(false);
    expect(mayDeletePhoto(left, "owner", old)).toBe(true);
  });
});

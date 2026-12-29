import { describe, expect, it } from "vitest";
import { buildPush, invitePush } from "./notify";
import type { Member, Trip } from "./types";

const NOW = 1_800_000_000_000;
const m = (id: string, name: string, userId: string | null): Member => ({ id, name, color: "indigo", userId, role: "member" });
const trip = (over: Partial<Trip> = {}) =>
  ({
    name: "Kashi yatra",
    memberUserIds: ["agent", "u1", "u3"],
    members: [m("m0", "Ravi Deshmukh", "agent"), m("m1", "Asha", "u1"), m("m2", "Meera", null), m("m3", "Imran", "u3")],
    agency: { ownerId: "agent", name: "Shree Yatra Travels" },
    ...over,
  }) as Trip;

describe("who hears about what", () => {
  it("sends an agency update to everyone else on the trip", () => {
    const t = trip({ updates: [{ id: "x", kind: "meeting", text: "Lobby at 5:15", by: "agent", at: NOW - 1000 }] });
    expect(buildPush("update", t, "agent", NOW)).toEqual({ title: "Kashi yatra: Meeting point", body: "Lobby at 5:15", tab: "itinerary", to: ["u1", "u3"] });
  });

  it("sends nothing for an old update, someone else's update, or a sender who isn't on the trip", () => {
    const old = trip({ updates: [{ id: "x", kind: "note", text: "Hi", by: "agent", at: NOW - 11 * 60_000 }] });
    expect(buildPush("update", old, "agent", NOW)).toBeNull();
    const fresh = trip({ updates: [{ id: "x", kind: "note", text: "Hi", by: "agent", at: NOW }] });
    expect(buildPush("update", fresh, "u1", NOW)).toBeNull();
    expect(buildPush("update", fresh, "stranger", NOW)).toBeNull();
  });

  it("tells the group when someone shifts the rest of a day", () => {
    const t = trip({ lastShift: { by: "u1", day: 2, minutes: 30, stops: 4, at: NOW } });
    const got = buildPush("shift", t, "u1", NOW);
    expect(got).toMatchObject({ title: "Kashi yatra: Day 2 moved", tab: "itinerary", to: ["agent", "u3"] });
    expect(got?.body).toContain("Asha moved the rest of the day 30 min later");
  });

  it("tells the group about a new expense, but not the agency", () => {
    const got = buildPush("expense", trip(), "u1", NOW, { title: "Lunch", createdBy: "u1", createdAt: NOW });
    expect(got).toEqual({ title: "Kashi yatra", body: "Asha added an expense: Lunch", tab: "expenses", to: ["u3"] });
  });

  it("refuses an expense the sender did not add", () => {
    expect(buildPush("expense", trip(), "u3", NOW, { title: "Lunch", createdBy: "u1", createdAt: NOW })).toBeNull();
  });

  it("sends a shared file to everyone and a private one to nobody", () => {
    const doc = { title: "Train tickets", createdBy: "agent", createdAt: NOW, visibility: "shared" as const };
    expect(buildPush("doc", trip(), "agent", NOW, doc)).toMatchObject({ body: "Ravi added to the Vault: Train tickets", tab: "vault", to: ["u1", "u3"] });
    expect(buildPush("doc", trip(), "agent", NOW, doc, 3)?.body).toBe("Ravi added 3 files to the Vault");
    expect(buildPush("doc", trip(), "agent", NOW, { ...doc, visibility: "private" })).toBeNull();
  });

  it("sends a ticket for one traveller to that traveller alone, once they have joined", () => {
    const doc = { title: "Flight", createdBy: "agent", createdAt: NOW, visibility: "shared" as const };
    expect(buildPush("doc", trip(), "agent", NOW, { ...doc, forMemberId: "m1" })).toMatchObject({ body: "Ravi sent you a ticket: Flight", to: ["u1"] });
    // Meera is on the list but not in the app yet
    expect(buildPush("doc", trip(), "agent", NOW, { ...doc, forMemberId: "m2" })).toBeNull();
  });

  it("has nobody to tell on a trip of one", () => {
    const solo = trip({ memberUserIds: ["agent"], updates: [{ id: "x", kind: "note", text: "Hi", by: "agent", at: NOW }] });
    expect(buildPush("update", solo, "agent", NOW)).toBeNull();
  });
});

describe("settle-ups, photos and joining", () => {
  const friends = trip({ agency: undefined, name: "Goa", ownerId: "u1" } as Partial<Trip>);

  it("a settle-up is told to the two people it is between, not the whole group and not the one who marked it", () => {
    const paid = { from: "m1", to: "m3", amountPaise: 50000, currency: "INR" as const, createdBy: "u1", createdAt: NOW - 1000 };
    expect(buildPush("payment", friends, "u1", NOW, paid)).toEqual({ title: "Goa", body: "Asha marked as paid: Asha to Imran, ₹500", tab: "expenses", to: ["u3"] });
    // Marked by a third person for the two of them: both hear
    const byRavi = { ...paid, createdBy: "agent" };
    expect(buildPush("payment", friends, "agent", NOW, byRavi)?.to).toEqual(["u1", "u3"]);
    // To someone with no account: nobody to tell. Old, or someone else's record: nothing.
    expect(buildPush("payment", friends, "u1", NOW, { ...paid, to: "m2" })).toBeNull();
    expect(buildPush("payment", friends, "u1", NOW, { ...paid, createdAt: NOW - 11 * 60_000 })).toBeNull();
    expect(buildPush("payment", friends, "u3", NOW, paid)).toBeNull();
    expect(buildPush("payment", friends, "u1", NOW, null)).toBeNull();
  });

  it("a batch of photos is one notification, and only for the sender's own new photo", () => {
    const photo = { uploaderMemberId: "m1", uploaderUid: "u1", uploadedAt: NOW - 1000 };
    expect(buildPush("photos", friends, "u1", NOW, photo, 12)).toEqual({ title: "Goa", body: "Asha added 12 photos", tab: "photos", to: ["agent", "u3"] });
    expect(buildPush("photos", friends, "u1", NOW, { uploaderMemberId: "m1", uploadedAt: NOW - 1000 })?.body).toBe("Asha added a photo");
    expect(buildPush("photos", friends, "u3", NOW, photo, 12)).toBeNull();
    expect(buildPush("photos", friends, "u1", NOW, { ...photo, uploadedAt: NOW - 3_600_000 }, 12)).toBeNull();
  });

  it("joining: the others hear of a new member, the admin of a request, the asker of being let in", () => {
    expect(invitePush("joined", friends, "u3")).toEqual({ title: "Goa", body: "Imran joined the trip", tab: "itinerary", to: ["agent", "u1"] });
    expect(invitePush("joined", friends, "stranger")).toBeNull();
    const asked = trip({ agency: undefined, name: "Goa", ownerId: "u1", joinRequests: [{ userId: "new", name: "Kiran Rao", email: null, requestedAt: NOW }] } as Partial<Trip>);
    expect(invitePush("request", asked, "new")).toEqual({ title: "Goa", body: "Kiran asked to join. Open the trip to let them in.", tab: "itinerary", open: "requests", to: ["u1"] });
    expect(invitePush("request", friends, "new")).toBeNull();
    expect(invitePush("approved", friends, "u3")).toEqual({ title: "Goa", body: "You're in. Open the trip to see the plan.", tab: "itinerary", to: ["u3"] });
    expect(invitePush("approved", friends, "new")).toBeNull();
  });
});


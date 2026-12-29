import { beforeEach, describe, expect, it } from "vitest";
import type { AppUser, Photo } from "../types";
import { LocalRepository } from "./local";

const shiv: AppUser = { id: "u_shiv", name: "Shiv", email: null, createdAt: 0, upiId: "shiv@okhdfcbank" };
const aarav: AppUser = { id: "u_aarav", name: "Aarav", email: "aarav@x.com", createdAt: 0, upiId: "aarav@ybl" };
const meera: AppUser = { id: "u_meera", name: "Meera", email: null, createdAt: 0 };

let repo: LocalRepository;
const tripOf = (id: string) => new Promise<NonNullable<Parameters<Parameters<LocalRepository["listenTrip"]>[1]>[0]>>((r) => repo.listenTrip(id, (t) => t && r(t))());

beforeEach(() => {
  repo = new LocalRepository();
  // Fresh in-memory DB per test (storage falls back to memory outside the browser)
  (repo as unknown as { db: unknown }).db = { version: 2, trips: {}, items: {} };
});

async function newTrip(policy: "open" | "approval") {
  const t = await repo.createTrip({ name: "Varanasi Getaway", startDate: "2026-12-18", dayCount: 4, travelerNames: ["Aarav", "Kabir"], theme: "sunset" }, shiv);
  await repo.updateTrip(t.id, { joinPolicy: policy });
  return t;
}

describe("joining", () => {
  it("owner gets their UPI ID on their member record", async () => {
    const t = await newTrip("open");
    expect(t.members[0]).toMatchObject({ name: "Shiv", role: "owner", upiId: "shiv@okhdfcbank" });
  });

  it("open trips: invite code joins straight away and claims the same-name traveler slot", async () => {
    const t = await newTrip("open");
    await repo.joinTrip(t.id, aarav, null);
    const after = await tripOf(t.id);
    expect(after.memberUserIds).toContain("u_aarav");
    expect(after.members.filter((m) => m.name === "Aarav")).toHaveLength(1);
    expect(after.members.find((m) => m.name === "Aarav")).toMatchObject({ userId: "u_aarav", upiId: "aarav@ybl" });
  });

  it("approval trips: joinTrip is refused, a request is recorded instead", async () => {
    const t = await newTrip("approval");
    await expect(repo.joinTrip(t.id, aarav, null)).rejects.toThrow(/Ask to join/);
    await repo.requestToJoin(t.id, aarav);
    await repo.requestToJoin(t.id, aarav); // idempotent
    const after = await tripOf(t.id);
    expect(after.memberUserIds).not.toContain("u_aarav");
    expect(after.joinRequests).toHaveLength(1);
  });

  it("pending requests are visible to the requester, but the trip is not in their orbits", async () => {
    const t = await newTrip("approval");
    await repo.requestToJoin(t.id, meera);
    const pending: string[] = [];
    const mine: string[] = [];
    repo.listenMyJoinRequests("u_meera", (ts) => pending.push(...ts.map((x) => x.id)))();
    repo.listenMyTrips("u_meera", (ts) => mine.push(...ts.map((x) => x.id)))();
    expect(pending).toEqual([t.id]);
    expect(mine).toEqual([]);
  });

  it("approve makes the requester a member and clears the request", async () => {
    const t = await newTrip("approval");
    await repo.requestToJoin(t.id, meera);
    await repo.approveJoinRequest(t.id, "u_meera");
    const after = await tripOf(t.id);
    expect(after.memberUserIds).toContain("u_meera");
    expect(after.members.at(-1)).toMatchObject({ name: "Meera", userId: "u_meera", role: "member" });
    expect(after.joinRequests).toEqual([]);
  });

  it("decline / withdraw removes the request without access", async () => {
    const t = await newTrip("approval");
    await repo.requestToJoin(t.id, meera);
    await repo.removeJoinRequest(t.id, "u_meera");
    const after = await tripOf(t.id);
    expect(after.joinRequests).toEqual([]);
    expect(after.memberUserIds).not.toContain("u_meera");
  });
});

describe("syncMemberProfile", () => {
  it("updates the user's name and UPI ID in every trip they belong to", async () => {
    const a = await newTrip("open");
    const b = await newTrip("open");
    await repo.syncMemberProfile({ ...shiv, name: "Shivprakash", upiId: "shiv@ybl" });
    for (const id of [a.id, b.id]) {
      expect((await tripOf(id)).members[0]).toMatchObject({ name: "Shivprakash", upiId: "shiv@ybl" });
    }
  });
});

describe("likes on a photo", () => {
  it("each person's like is added or taken away on its own, whatever list the phone last saw", async () => {
    const t = await newTrip("open");
    const photo = { id: "p1", tripId: t.id, favBy: [] as string[] } as unknown as Photo;
    await repo.add(t.id, "photos", photo);
    const likes = () => new Promise<string[]>((r) => repo.listen(t.id, "photos", (items) => r(items[0]?.favBy ?? []))());
    // Two people tap at the same moment: neither write carries the other's stale list
    await Promise.all([repo.setLike(t.id, "p1", "u_shiv", true), repo.setLike(t.id, "p1", "u_aarav", true)]);
    expect((await likes()).sort()).toEqual(["u_aarav", "u_shiv"]);
    await repo.setLike(t.id, "p1", "u_shiv", true);
    expect((await likes()).sort()).toEqual(["u_aarav", "u_shiv"]);
    await repo.setLike(t.id, "p1", "u_shiv", false);
    expect(await likes()).toEqual(["u_aarav"]);
  });
});

it("a trip is bare until something is added to it", async () => {
  const t = await newTrip("open");
  expect((await repo.tripIfBare(t.id))?.id).toBe(t.id);
  await repo.add(t.id, "checklist", { id: "c1", tripId: t.id, group: "Bring", text: "Passports", done: false, createdAt: 1, createdBy: "u_shiv" } as never);
  expect(await repo.tripIfBare(t.id)).toBeNull();
});

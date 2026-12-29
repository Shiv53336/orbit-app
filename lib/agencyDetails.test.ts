import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Trip, TripAgency } from "./types";

const h = vi.hoisted(() => ({ store: {} as Record<string, unknown>, docs: [] as { data: Record<string, unknown>; ok: () => void; no: (e: unknown) => void }[], online: true }));
vi.mock("./storage", () => ({ readJSON: (k: string, d: unknown) => h.store[k] ?? d, writeJSON: (k: string, v: unknown) => ((h.store[k] = v), true) }));
vi.mock("./firebase", () => ({ firebaseDb: () => ({}) }));
vi.mock("firebase/firestore", () => ({
  doc: () => ({}),
  // The account answers when the test says so
  setDoc: (_ref: unknown, data: Record<string, unknown>) => new Promise<void>((ok, no) => h.docs.push({ data, ok, no })),
}));

import { AGENCY_SAVE_FAILED, agencyNow, forgetAgencyCache, newerAgency, patchAgency, removeAgency, resendAgency, saveAgency, type Agency } from "./agency";
import { changeDetails, sayDetails } from "./agencyDetails";
import { applyChange, same } from "./merge";

const ME = "me";
const start: Agency = { name: "Old", city: "Pune", phone: "+91 1", logo: null, createdAt: 1 };
const trip = (id: string, over: Partial<TripAgency> = {}): Trip => ({ id, startDate: "2999-01-01", days: [{ title: "", stops: [] }], agency: { ownerId: ME, name: "Old", city: "Pune", phone: "+91 1", leaders: ["l1"], ...over } }) as unknown as Trip;

/** A cloud as Orbit's is: a trip takes what changed between `base` and the patch, and nothing else */
function cloud(trips: Trip[], refuse: string[] = []) {
  const server = new Map(trips.map((t) => [t.id, t]));
  return {
    kind: "firebase" as const,
    server,
    of: (id: string) => server.get(id)!.agency!,
    allSaved: async () => h.online,
    updateTrip: async (id: string, patch: Partial<Trip>, base?: Trip) => {
      if (refuse.includes(id)) throw Object.assign(new Error("no"), { code: "permission-denied" });
      if (same(base!.agency, patch.agency)) return;
      const t = server.get(id)!;
      server.set(id, { ...t, ...applyChange({ before: { agency: base!.agency }, after: { agency: patch.agency } }, t) });
    },
  };
}
const settle = async () => {
  await vi.advanceTimersByTimeAsync(0);
  h.docs.splice(0).forEach((d) => d.ok());
  await vi.advanceTimersByTimeAsync(400);
};
let said: unknown[] = [];

beforeEach(async () => {
  vi.useFakeTimers();
  h.store = {};
  h.docs = [];
  h.online = true;
  said = [];
  vi.stubGlobal("window", { dispatchEvent: (e: CustomEvent) => said.push([e.type, e.detail]) });
  vi.stubGlobal("navigator", { onLine: true });
  forgetAgencyCache();
  await saveAgency(ME, start, false);
  return async () => {
    // What was just written is forgotten after a few seconds
    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

describe("changing the agency's details", () => {
  it("shows them on this phone at once, then says on how many trips they are", async () => {
    const repo = cloud([trip("a"), trip("b")]);
    const c = changeDetails(repo, [...repo.server.values()], ME, { name: "New" })!;
    expect(agencyNow(ME)!.name).toBe("New");
    await settle();
    expect(sayDetails(await c.saved)).toEqual({ text: "Saved, and changed on 2 trips", problem: false });
    expect(repo.of("a")).toMatchObject({ name: "New", city: "Pune", leaders: ["l1"] });
  });

  it("two quick changes from the same picture of the trips: undoing the second keeps the first", async () => {
    const repo = cloud([trip("a")]);
    // The screen has not seen the first change come back yet when the second is made
    const stale = [...repo.server.values()];
    const one = changeDetails(repo, stale, ME, { name: "New" })!;
    const two = changeDetails(repo, stale, ME, { city: "Nashik" })!;
    await settle();
    await one.saved;
    expect(repo.of("a")).toMatchObject({ name: "New", city: "Nashik" });
    const undone = two.undo();
    await settle();
    await undone;
    expect(agencyNow(ME)).toMatchObject({ name: "New", city: "Pune" });
    expect(repo.of("a")).toMatchObject({ name: "New", city: "Pune" });
  });

  it("the same detail twice: undo goes one step back, not two", async () => {
    const repo = cloud([trip("a")]);
    const stale = [...repo.server.values()];
    changeDetails(repo, stale, ME, { name: "Second" });
    const last = changeDetails(repo, stale, ME, { name: "Third" })!;
    await settle();
    const undone = last.undo();
    await settle();
    await undone;
    expect(agencyNow(ME)!.name).toBe("Second");
    expect(repo.of("a").name).toBe("Second");
  });

  it("an older undo tapped late does not take a newer change with it", async () => {
    const repo = cloud([trip("a")]);
    const stale = [...repo.server.values()];
    const one = changeDetails(repo, stale, ME, { name: "Second", phone: "+91 2" })!;
    changeDetails(repo, stale, ME, { name: "Third" });
    await settle();
    const undone = one.undo();
    await settle();
    await undone;
    expect(agencyNow(ME)).toMatchObject({ name: "Third", phone: "+91 1" });
    expect(repo.of("a")).toMatchObject({ name: "Third", phone: "+91 1" });
  });

  it("an undo reaches the trips, and takes out a detail that was not there before", async () => {
    const repo = cloud([trip("a", { city: undefined })]);
    await patchAgency(ME, { city: "" }, false);
    const c = changeDetails(repo, [...repo.server.values()], ME, { city: "Goa" })!;
    await settle();
    expect(repo.of("a").city).toBe("Goa");
    const undone = c.undo();
    await settle();
    expect((await undone).trips.changed).toBe(1);
    expect(repo.of("a").city).toBeUndefined();
  });

  it("counts only the trips that took it, and says which did not", async () => {
    const repo = cloud([trip("a"), trip("b"), trip("c")], ["b"]);
    const c = changeDetails(repo, [...repo.server.values()], ME, { phone: "+91 2" })!;
    await settle();
    const o = await c.saved;
    expect(o.trips).toEqual({ changed: 2, failed: 1, waiting: false });
    expect(sayDetails(o)).toEqual({ text: "Saved, but 1 trip still shows the old details. You can try again in Agency details.", problem: true });
    expect(repo.of("b").phone).toBe("+91 1");
  });

  it("does not claim a change on trips it could not reach yet", async () => {
    h.online = false;
    const repo = cloud([trip("a")]);
    const c = changeDetails(repo, [...repo.server.values()], ME, { name: "New" })!;
    await vi.advanceTimersByTimeAsync(1500);
    const o = await c.saved;
    expect(o).toEqual({ account: "waiting", trips: { changed: 1, failed: 0, waiting: true } });
    expect(sayDetails(o)!.text).toBe("Saved. 1 trip will show it in a moment.");
    expect(sayDetails(o, "Saved", true)!.text).toBe("Saved on this phone. 1 trip will change when you are online.");
    expect(sayDetails(o, "City removed", true)!.text).toBe("City removed on this phone. 1 trip will change when you are online.");
  });
});

describe("when the account does not take it", () => {
  const no = () => h.docs.splice(0).forEach((d) => d.no(Object.assign(new Error("no"), { code: "permission-denied" })));

  it("says so once, keeps the change on this phone, and tries again by itself", async () => {
    const p = patchAgency(ME, { name: "New" }, true);
    await vi.advanceTimersByTimeAsync(0);
    no();
    expect(await p).toBe("failed");
    expect(said).toEqual([[AGENCY_SAVE_FAILED, { removed: false }]]);
    expect(agencyNow(ME)!.name).toBe("New");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.docs).toHaveLength(1);
    no();
    await vi.advanceTimersByTimeAsync(60_000);
    // Told once, not at every try
    expect(said).toHaveLength(1);
    expect(h.docs[0].data).toMatchObject({ agency: { name: "New" }, agencyRemoved: false });
    h.docs.splice(0).forEach((d) => d.ok());
    await vi.advanceTimersByTimeAsync(200_000);
    expect(h.docs).toHaveLength(0);
  });

  it("'Try again' sends it now, and says so when it is still not taken", async () => {
    const p = patchAgency(ME, { name: "New" }, true);
    await vi.advanceTimersByTimeAsync(0);
    no();
    await p;
    const again = resendAgency(ME);
    await vi.advanceTimersByTimeAsync(0);
    no();
    expect(await again).toBe("failed");
    expect(said).toHaveLength(2);
    const third = resendAgency(ME);
    await settle();
    expect(await third).toBe("saved");
    expect(await resendAgency(ME)).toBe("saved");
    expect(h.docs).toHaveLength(0);
  });

  it("a slow answer does not hold the screen up; a refusal that comes later is still said", async () => {
    const p = patchAgency(ME, { name: "New" }, true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toBe("waiting");
    no();
    await vi.advanceTimersByTimeAsync(0);
    expect(said).toHaveLength(1);
  });

  it("an older save that fails says nothing when a newer one is on its way", async () => {
    void patchAgency(ME, { name: "One" }, true);
    const two = patchAgency(ME, { name: "Two" }, true);
    await vi.advanceTimersByTimeAsync(0);
    const [first, second] = h.docs.splice(0);
    first.no(new Error("no"));
    second.ok();
    expect(await two).toBe("saved");
    expect(said).toEqual([]);
  });

  it("a removal that was not taken is said, and does not bring the agency back", async () => {
    const p = removeAgency(ME, true);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.docs[0].data).toMatchObject({ agency: null, agencyRemoved: true });
    no();
    expect(await p).toBe("failed");
    expect(said).toEqual([[AGENCY_SAVE_FAILED, { removed: true }]]);
    expect(newerAgency({ agency: null, at: 300, unsent: true }, { agency: start, at: 200 })).toBe("send");
    // Set up again on another device after that: it stands
    expect(newerAgency({ agency: null, at: 300, unsent: true }, { agency: start, at: 400 })).toBe("remote");
  });
});

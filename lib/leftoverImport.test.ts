import { afterEach, describe, expect, it, vi } from "vitest";
import { IMPORT_NAME, isLeftover, removeLeftover } from "./leftoverImport";
import type { Trip } from "./types";

const made = (o: Partial<Trip> = {}) => ({ name: IMPORT_NAME, ownerId: "me", members: [{ id: "m0" }], days: [{ title: "", stops: [] }], plan: "free", ...o }) as unknown as Trip;

describe("a trip left over from an import that was cut off", () => {
  it("is one nobody has touched", () => {
    expect(isLeftover(made(), "me")).toBe(true);
  });
  it("is not one with a name, stops, people or a pass of its own", () => {
    const stop = { id: "s" } as never;
    const own: Partial<Trip>[] = [{ name: "Goa" }, { days: [{ title: "", stops: [stop] }] }, { days: [made().days[0], made().days[0]] }, { members: [{}, {}] as never }, { plan: "pass" }, { ownerId: "someone" }];
    for (const o of own) expect(isLeftover(made(o), "me")).toBe(false);
  });
});

describe("taking such a trip away", () => {
  const run = async (tripIfBare: () => Promise<Trip | null>, deleteTrip = vi.fn(async () => {})) => ({ end: await removeLeftover({ tripIfBare, deleteTrip }, "t1", "me", 30), deleted: deleteTrip.mock.calls.length });
  it("happens when the server says it is still empty", async () => {
    expect(await run(async () => made())).toEqual({ end: "gone", deleted: 1 });
  });
  it("never happens to a trip with something in it, or one that was changed elsewhere", async () => {
    expect(await run(async () => null)).toEqual({ end: "kept", deleted: 0 });
    expect(await run(async () => made({ name: "Goa" }))).toEqual({ end: "kept", deleted: 0 });
  });
  it("waits for another time when nobody can say", async () => {
    expect(await run(() => Promise.reject(new Error("offline")))).toEqual({ end: "unknown", deleted: 0 });
    expect(await run(() => new Promise(() => {}))).toEqual({ end: "unknown", deleted: 0 });
  });
});

describe("what is kept of an import when Orbit is closed", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("opens the trip on its import again, and forgets it once the plan is in", async () => {
    const kept = new Map([["orbit.v1.importTrips", '["t1"]']]);
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } });
    vi.resetModules();
    const ui = await import("./ui-state");
    expect(ui.interruptedImports.has("t1")).toBe(true);
    expect(ui.getTripUI("t1")).toMatchObject({ importOpen: true, nameFromPlan: true });
    ui.patchTripUI("t2", { nameFromPlan: true });
    expect(kept.get("orbit.v1.importTrips")).toBe('["t1","t2"]');
    ui.patchTripUI("t1", { nameFromPlan: false });
    expect(kept.get("orbit.v1.importTrips")).toBe('["t2"]');
  });
});

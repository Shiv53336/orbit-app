import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("window", {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
});

/** The app started again: the module has nothing in memory, the phone keeps what it wrote */
async function start() {
  vi.resetModules();
  return import("./waitingPlan");
}
const plan = (tripId: string, uid = "u1") => ({ tripId, uid, name: `${tripId}.pdf`, kind: "pdf" as const, blobKey: `wait-${tripId}`, at: 1 });

describe("an itinerary waiting to be read", () => {
  beforeEach(() => store.clear());

  it("belongs to its own trip and person, and is there after the app was closed", async () => {
    let w = await start();
    w.setWaitingPlan(plan("a"));
    w.setWaitingPlan(plan("b"));
    w = await start();
    expect(w.waitingPlan("a", "u1")).toMatchObject({ name: "a.pdf", blobKey: "wait-a", reading: false });
    expect(w.waitingPlan("b", "u1")?.name).toBe("b.pdf");
    expect(w.waitingPlan("c", "u1")).toBeNull();
    expect(w.waitingPlan("a", "someone else")).toBeNull();
    expect([w.hasWaitingPlans("u1"), w.hasWaitingPlans("someone else")]).toEqual([true, false]);
  });

  it("closed in the middle of reading, it is only waiting again, with what went wrong kept", async () => {
    let w = await start();
    w.setWaitingPlan(plan("a"));
    w.patchWaitingPlan("a", { reading: true, problem: "No answer." });
    expect(w.waitingPlan("a", "u1")?.reading).toBe(true);
    w = await start();
    expect(w.waitingPlan("a", "u1")).toMatchObject({ reading: false, problem: "No answer." });
  });

  it("goes when it is read or thrown away, and with its trip", async () => {
    const w = await start();
    w.setWaitingPlan(plan("a"));
    w.setWaitingPlan(plan("b"));
    let told = 0;
    w.subscribeWaitingPlans(() => told++);
    expect(w.forgetWaitingPlan("a")).toEqual(["wait-a"]);
    expect(w.forgetWaitingPlan("a")).toEqual([]);
    expect(told).toBe(1);
    const { forgetTripWaiting } = await import("./waitingPhotos");
    expect(forgetTripWaiting("b")).toEqual(["wait-b"]);
    expect(w.waitingPlan("b", "u1")).toBeNull();
  });
});

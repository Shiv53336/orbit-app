import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ on: {} as Record<string, (x: unknown) => void>, answer: true, unregistered: 0, removed: [] as unknown[] }));
vi.mock("./native", () => ({ isNative: () => true }));
vi.mock("./repo", () => ({ repo: () => ({ kind: "firebase" }) }));
vi.mock("./router", () => ({ navigate: () => {} }));
vi.mock("./analytics", () => ({ reportError: () => {} }));
vi.mock("./cloud", () => ({ callFunction: async () => ({}) }));
vi.mock("./firebase", () => ({ firebaseDb: () => ({}) }));
vi.mock("firebase/firestore", () => ({
  arrayRemove: (v: string) => ({ remove: v }),
  arrayUnion: (v: string) => ({ add: v }),
  doc: () => ({}),
  // With no signal Firestore keeps the write and never answers
  setDoc: (_: unknown, d: { pushTokens: unknown }) => (h.removed.push(d.pushTokens), h.answer ? Promise.resolve() : new Promise(() => {})),
}));
vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    checkPermissions: async () => ({ receive: "granted" }),
    removeAllListeners: async () => {},
    addListener: async (name: string, f: (x: unknown) => void) => void (h.on[name] = f),
    createChannel: async () => {},
    register: async () => h.on.registration({ value: "phone-1" }),
    unregister: async () => void h.unregistered++,
  },
}));

beforeEach(() => {
  Object.assign(h, { answer: true, unregistered: 0, removed: [] });
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const settled = async (p: Promise<void>, ms: number) => {
  let done = false;
  void p.then(() => (done = true));
  await vi.advanceTimersByTimeAsync(ms);
  return done;
};

it("PRO-13: signing out goes on when the server never answers", async () => {
  const { startPush, stopPush } = await import("./push");
  await startPush("asha", () => {});
  await vi.advanceTimersByTimeAsync(10);
  h.answer = false;
  h.removed = [];
  expect(await settled(stopPush("asha"), 3000)).toBe(true);
  expect(h.removed).toEqual([{ remove: "phone-1" }]);
  expect(h.unregistered).toBe(1);
});

it("doesn't wait when it answers, or when this phone had no notifications", async () => {
  const { startPush, stopPush } = await import("./push");
  await startPush("asha", () => {});
  expect(await settled(stopPush("asha"), 50)).toBe(true);
  h.unregistered = 0;
  expect(await settled(stopPush("asha"), 0)).toBe(true);
  expect(h.unregistered).toBe(0);
});

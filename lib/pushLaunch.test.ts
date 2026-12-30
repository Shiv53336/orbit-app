import { beforeEach, expect, it, vi } from "vitest";

/** A made-up phone: what Android answers, what was asked of it, and what reached the account. */
const h = vi.hoisted(() => ({
  native: true, state: "prompt", answer: "granted", asks: 0, registers: 0, prefs: {} as Record<string, unknown>,
  saved: [] as unknown[], refuse: false, errors: [] as string[], channels: [] as { id: string }[], on: {} as Record<string, (x: unknown) => void>,
  front: [] as (() => void)[],
}));
vi.mock("./native", () => ({ isNative: () => h.native }));
vi.mock("./repo", () => ({ repo: () => ({ kind: "firebase" }) }));
vi.mock("./router", () => ({ navigate: () => {} }));
vi.mock("./storage", () => ({ getPrefs: () => h.prefs, setPrefs: (p: object) => Object.assign(h.prefs, p), readJSON: (_: string, d: unknown) => d, writeJSON: () => true }));
vi.mock("./analytics", () => ({ reportError: (_: unknown, where: string) => void h.errors.push(where) }));
vi.mock("./cloud", () => ({ callFunction: async () => ({}) }));
vi.mock("./firebase", () => ({ firebaseDb: () => ({}) }));
vi.mock("firebase/firestore", () => ({
  arrayRemove: (v: string) => ({ remove: v }),
  arrayUnion: (v: string) => ({ add: v }),
  doc: (_: unknown, ...path: string[]) => path.join("/"),
  setDoc: async (where: string, d: { pushTokens: unknown }) => {
    if (h.refuse) throw new Error("permission-denied");
    h.saved.push([where, d.pushTokens]);
  },
}));
vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    checkPermissions: async () => ({ receive: h.state }),
    requestPermissions: async () => (h.asks++, (h.state = h.answer), { receive: h.state }),
    removeAllListeners: async () => {},
    addListener: async (name: string, f: (x: unknown) => void) => void (h.on[name] = f),
    createChannel: async (c: { id: string }) => void h.channels.push(c),
    register: async () => (h.registers++, h.on.registration({ value: "phone-1" })),
    unregister: async () => {},
  },
}));

const settle = () => new Promise((r) => setTimeout(r, 5));
const toFront = async () => (h.front.forEach((f) => f()), settle());
async function phone(over: Partial<typeof h> = {}) {
  Object.assign(h, { native: true, state: "prompt", answer: "granted", asks: 0, registers: 0, prefs: {}, saved: [], refuse: false, errors: [], channels: [], front: [] }, over);
  vi.resetModules();
  return import("./push");
}
beforeEach(() => {
  vi.stubGlobal("window", Object.assign(new EventTarget()));
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener: (_: string, f: () => void) => void h.front.push(f) });
  vi.stubGlobal("navigator", { onLine: true });
});

it("asks when Orbit opens, and this phone is then on the account of whoever is signed in", async () => {
  const p = await phone();
  await p.startPush("asha", () => {});
  expect(h.saved).toEqual([]);
  await p.askAtLaunch();
  await settle();
  expect(h.asks).toBe(1);
  expect(h.saved).toEqual([["users/asha", { add: "phone-1" }]]);
  expect(h.channels.map((c) => c.id)).toEqual(["trip"]);
});

it("asked before signing in: the phone is saved once somebody signs in", async () => {
  const p = await phone();
  await p.askAtLaunch();
  expect([h.asks, h.registers]).toEqual([1, 0]);
  await p.startPush("ravi", () => {});
  await settle();
  expect(h.saved).toEqual([["users/ravi", { add: "phone-1" }]]);
});

it("a no is not asked again at the next openings, and Turn on still can", async () => {
  const p = await phone({ answer: "prompt-with-rationale" });
  await p.startPush("asha", () => {});
  await p.askAtLaunch();
  await p.askAtLaunch();
  expect(h.asks).toBe(1);
  expect(await p.alertState()).toBe("ask");
  h.answer = "granted";
  expect(await p.askPush("asha")).toBe("on");
  await settle();
  expect(h.saved).toHaveLength(1);
});

it.each([
  ["already allowed (or Android 12 and older)", { state: "granted" }],
  ["refused for good", { state: "denied" }],
  ["turned off in Orbit", { prefs: { alertsOff: true } }],
  ["a browser", { native: false }],
])("no question: %s", async (_, over) => {
  const p = await phone(over);
  await p.askAtLaunch();
  expect(h.asks).toBe(0);
});

it("the screens that show the state hear of the answer", async () => {
  const p = await phone();
  const heard = vi.fn();
  window.addEventListener(p.ALERTS_CHANGED, heard);
  await p.askAtLaunch();
  expect(heard).toHaveBeenCalledTimes(1);
});

it("allowed in the phone's settings: registered when Orbit comes back to the front", async () => {
  const p = await phone({ state: "denied" });
  await p.startPush("asha", () => {});
  expect(h.registers).toBe(0);
  h.state = "granted";
  await toFront();
  expect(h.saved).toEqual([["users/asha", { add: "phone-1" }]]);
  await toFront();
  expect(h.registers).toBe(1);
});

it("an address the server refused is reported, and tried again", async () => {
  const p = await phone({ state: "granted", refuse: true });
  await p.startPush("asha", () => {});
  await settle();
  expect(h.errors).toEqual(["push:token"]);
  h.refuse = false;
  await toFront();
  expect(h.saved).toEqual([["users/asha", { add: "phone-1" }]]);
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthService } from "./auth";
import type { AppUser } from "./types";

/**
 * Signing in on a new phone: the account's saved profile has to arrive before the first-time profile step opens.
 * A quick "Continue to Orbit" used to write the Google name over the person's own and erase their UPI ID.
 */
const google = { uid: "u1", displayName: "Shivprakash G", email: "shiv@example.com", metadata: {}, providerData: [] };
const fake = vi.hoisted(() => ({
  notify: (_: unknown) => {},
  current: null as unknown,
  reads: [] as { resolve: (data: object | null) => void; reject: (e: unknown) => void }[],
  writes: [] as Record<string, unknown>[],
}));

vi.mock("./firebase", () => ({ firebaseAuth: () => ({ get currentUser() { return fake.current; } }), firebaseDb: () => ({}) }));
vi.mock("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: () => new Promise((resolve, reject) => fake.reads.push({ resolve: (data) => resolve({ exists: () => !!data, data: () => data }), reject })),
  setDoc: async (_: unknown, data: Record<string, unknown>) => void fake.writes.push(data),
}));
vi.mock("firebase/auth", () => ({
  getRedirectResult: async () => null,
  onAuthStateChanged: (_: unknown, cb: (u: unknown) => void) => void (fake.notify = cb),
  // As Firebase does it: whoever listens hears of the account before the sign-in call comes back
  signInWithPopup: async () => {
    fake.current = google;
    fake.notify(google);
    return { user: google };
  },
  signOut: async () => {
    fake.current = null;
    fake.notify(null);
  },
  GoogleAuthProvider: class {
    setCustomParameters() {}
  },
}));

const tick = () => new Promise((r) => setTimeout(r, 0));
let store: Map<string, string>;
let svc: AuthService;
let seen: (AppUser | null)[];

async function open() {
  vi.resetModules();
  svc = (await import("./auth")).auth();
  seen = [];
  svc.onChange((u) => seen.push(u));
}

beforeEach(async () => {
  store = new Map();
  fake.reads.length = fake.writes.length = 0;
  fake.current = null;
  vi.stubGlobal("window", {
    location: { origin: "http://localhost:3000" },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  await open();
});

describe("the saved profile on a new phone", () => {
  it("is waited for, then used as it was saved", async () => {
    const signing = svc.signIn();
    await tick();
    expect(svc.current()).toMatchObject({ id: "u1", profileCheck: "checking" });
    expect(fake.reads).toHaveLength(1); // the sign-in and Firebase's notice of it ask once
    fake.reads[0].resolve({ name: "Shiv", upiId: "shiv@upi", profileCompletedAt: 5 });
    expect(await signing).toMatchObject({ name: "Shiv", upiId: "shiv@upi", profileCompletedAt: 5 });
    expect(svc.current()).not.toHaveProperty("profileCheck");
    // The first-time step never had a moment to open
    expect(seen.some((u) => u && !u.profileCompletedAt && !u.profileCheck)).toBe(false);
    expect(fake.writes).toEqual([]);
  });

  it("someone with no profile yet gets the first-time step", async () => {
    const signing = svc.signIn();
    await tick();
    fake.reads[0].resolve(null);
    const u = await signing;
    expect(u).toMatchObject({ name: "Shivprakash G", profileCompletedAt: null });
    expect(u).not.toHaveProperty("profileCheck");
    await svc.updateProfile({ name: "Shiv" });
    expect(fake.writes[0]).toMatchObject({ name: "Shiv" });
    expect(fake.writes[0]).not.toHaveProperty("upiId");
  });

  it("no answer is not a new person: it is asked again", async () => {
    const signing = svc.signIn();
    await tick();
    fake.reads[0].reject(Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" }));
    expect(await signing).toMatchObject({ profileCheck: "failed" });
    const again = svc.retryProfileCheck();
    expect(svc.current()).toMatchObject({ profileCheck: "checking" });
    fake.reads[1].resolve({ name: "Shiv", upiId: "shiv@upi", profileCompletedAt: 5 });
    await again;
    expect(svc.current()).toMatchObject({ name: "Shiv", upiId: "shiv@upi", profileCompletedAt: 5 });
  });

  it("signing out while waiting stays signed out", async () => {
    const signing = svc.signIn();
    await tick();
    await svc.signOut();
    fake.reads[0].resolve({ name: "Shiv", profileCompletedAt: 5 });
    await signing;
    expect(svc.current()).toBeNull();
  });

  it("Orbit closed before the profile was confirmed asks again at the next start", async () => {
    void svc.signIn();
    await tick();
    expect(store.get("orbit.v1.session")).not.toContain("profileCheck");
    await open();
    expect(svc.current()).toMatchObject({ id: "u1", profileCheck: "checking" });
  });

  it("only an edited UPI ID is written", async () => {
    const signing = svc.signIn();
    await tick();
    fake.reads[0].resolve({ name: "Shiv", upiId: "shiv@upi", profileCompletedAt: 5 });
    await signing;
    await svc.updateProfile({ name: "Shiv G" });
    expect(fake.writes[0]).not.toHaveProperty("upiId");
    await svc.updateProfile({ upiId: "" });
    expect(fake.writes[1]).toMatchObject({ name: "Shiv G", upiId: null });
  });
});

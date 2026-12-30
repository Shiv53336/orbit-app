import { describe, expect, it } from "vitest";
import { codeFromReferrer, installInvite, installInviteDone, playStoreInvite } from "./installInvite";

const phone = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const CODE = "ORB-GOA7K2MX9QP";
const NOW = 1_800_000_000_000;

describe("an invite that outlasts installing the app", () => {
  it("the store link carries the code, and the app reads the same code back", () => {
    const url = new URL(playStoreInvite(CODE));
    expect(url.origin + url.pathname).toBe("https://play.google.com/store/apps/details");
    expect(url.searchParams.get("id")).toBe("com.minionlabs.orbit");
    expect(codeFromReferrer(url.searchParams.get("referrer"))).toBe(CODE);
  });

  it("reads it among other words, still encoded, and in small letters", () => {
    expect(codeFromReferrer(`utm_source=wa&orbit_join=${CODE}`)).toBe(CODE);
    expect(codeFromReferrer(`orbit_join%3D${CODE}`)).toBe(CODE);
    expect(codeFromReferrer(`utm_source%3Dwa%26orbit_join%3D${CODE}`)).toBe(CODE);
    expect(codeFromReferrer("orbit_join=orb-goa7k2mx9qp")).toBe(CODE);
  });

  it("finds nothing in an ordinary install, or in something that is no code", () => {
    for (const r of [undefined, null, "", "utm_source=google-play&utm_medium=organic", "orbit_join=", "orbit_join=ORB-", "orbit_join=ORB-X/../../privacy", "orbit_join=hello", "gclid=ORB-GOA7K2MX9QP", "%"]) {
      expect(codeFromReferrer(r), String(r)).toBeNull();
    }
  });

  it("comes back on every start until it is answered, and asks Play only once", async () => {
    const store = phone();
    let asked = 0;
    const read = async () => (asked++, { referrer: `orbit_join=${CODE}`, begunAt: NOW / 1000 - 60 });
    expect(await installInvite(read, store, NOW)).toBe(CODE);
    // Closed before signing in, and opened again
    expect(await installInvite(read, store, NOW)).toBe(CODE);
    installInviteDone(store);
    expect(await installInvite(read, store, NOW)).toBeNull();
    expect(asked).toBe(1);
  });

  it("an ordinary install is asked about once", async () => {
    const store = phone();
    let asked = 0;
    const read = async () => (asked++, { referrer: "utm_source=google-play&utm_medium=organic", begunAt: 0 });
    expect(await installInvite(read, store, NOW)).toBeNull();
    expect(await installInvite(read, store, NOW)).toBeNull();
    expect(asked).toBe(1);
  });

  it("tries again on the next start when Play couldn't be reached", async () => {
    const store = phone();
    expect(await installInvite(() => Promise.reject(new Error("unavailable")), store, NOW)).toBeNull();
    expect(await installInvite(async () => ({ referrer: `orbit_join=${CODE}` }), store, NOW)).toBe(CODE);
  });

  it("leaves an invite from long ago alone", async () => {
    expect(await installInvite(async () => ({ referrer: `orbit_join=${CODE}`, begunAt: NOW / 1000 - 40 * 86_400 }), phone(), NOW)).toBeNull();
  });

  it("gives way to an invite link opened while Play was still looking", async () => {
    const store = phone();
    const read = async () => {
      installInviteDone(store);
      return { referrer: `orbit_join=${CODE}` };
    };
    expect(await installInvite(read, store, NOW)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { signOutWords } from "./signOut";

describe("what is said before signing out", () => {
  it("PRO-14: photos that are only on the phone are counted, with why", () => {
    const three = signOutWords(true, { photos: [{ waiting: "photos" }, { waiting: "photos" }, { waiting: "photos" }], rest: false });
    expect(three.message).toMatch(/^3 photos are only on this phone: the trip has no room for more\./);
    expect(three.go).toBe("Sign out anyway");
    expect(signOutWords(true, { photos: [{ waiting: "signal" }], rest: false }).message).toMatch(/^1 photo is only on this phone, waiting for a signal\./);
    expect(signOutWords(true, { photos: [{ waiting: "signal" }, { waiting: "people" }], rest: true }).message).toMatch(/for 1 of them the trip has no room for more\. Other changes haven't uploaded yet\./);
  });
  it("everything sent: it only says that this phone is cleared", () => {
    expect(signOutWords(true, null).go).toBe("Sign out");
    expect(signOutWords(true, null).message).toMatch(/leave this phone/);
    expect(signOutWords(false, null).message).toMatch(/stay on this phone/);
  });
});

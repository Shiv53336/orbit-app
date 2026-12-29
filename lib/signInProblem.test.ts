import { describe, expect, it } from "vitest";
import { googleProblemText } from "./signInProblem";

const fb = (code: string) => Object.assign(new Error(`Firebase: Error (${code}).`), { code });

describe("what a failed Google sign-in says", () => {
  it("says what to do, never Firebase's own words", () => {
    expect(googleProblemText(fb("auth/network-request-failed"))).toBe("No internet, or it's too slow right now. Check your connection and try again.");
    expect(googleProblemText(fb("auth/internal-error"))).toBe("Orbit couldn't reach Google. Check your connection and try again.");
    expect(googleProblemText(fb("auth/too-many-requests"))).toMatch(/^Too many tries/);
    expect(googleProblemText(fb("auth/user-disabled"))).toBe("This account has been turned off.");
    for (const err of [fb("auth/internal-error"), fb("auth/web-storage-unsupported"), fb("auth/account-exists-with-different-credential"), new Error("Google sign-in didn't return an ID token — check SHA-1 in Firebase"), new Error(""), null, "x"]) {
      for (const emailLink of [true, false]) expect(googleProblemText(err, { emailLink })).not.toMatch(/firebase|auth\/|SHA|token|error/i);
    }
  });
  it("knows a phone with no Google account, and offers the email link only where it is on", () => {
    const none = new Error("No credentials available");
    expect(googleProblemText(none, { emailLink: true })).toContain("Email me a sign-in link");
    expect(googleProblemText(none)).toBe("There's no Google account on this phone yet. Add one in the phone's settings.");
  });
});

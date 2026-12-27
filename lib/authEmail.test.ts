import { describe, expect, it } from "vitest";
import {
  askReduce,
  askStart,
  checkTestLink,
  cleanEmail,
  emailLinkOn,
  emailTypoHint,
  finishReduce,
  finishStart,
  fmtWait,
  looksLikeEmail,
  nextPending,
  openInAppUrl,
  parseEmailLink,
  PENDING_MAX_AGE_MS,
  pendingStillGood,
  problemFromCode,
  problemText,
  resendLeft,
  resendWaitSeconds,
  returnUrl,
  TEST_API_KEY,
  withoutLinkParams,
  type AskState,
  type EmailProblem,
  type FinishState,
  type PendingEmail,
} from "./authEmail";

const T0 = 1_800_000_000_000;
const SITE = "https://orbit-7ae96.web.app";
/** What Firebase adds to the return address when the link is opened in a browser */
const FB = "apiKey=AIzaKEY&oobCode=CODE123&mode=signIn&lang=en";

describe("the setting", () => {
  it("is off in a production build with Firebase until it is switched on", () => {
    expect(emailLinkOn(undefined, undefined, "production")).toBe(false);
    expect(emailLinkOn("", "google", "production")).toBe(false);
    expect(emailLinkOn("1", undefined, "production")).toBe(true);
  });
  it("is on for device sign-in and local development, and can be switched off", () => {
    expect(emailLinkOn(undefined, "device", "production")).toBe(true);
    expect(emailLinkOn(undefined, undefined, "development")).toBe(true);
    expect(emailLinkOn("0", "device", "development")).toBe(false);
  });
});

describe("email addresses", () => {
  it("accepts addresses and refuses names, spaces and half-typed ones", () => {
    for (const ok of ["asha@example.com", " Asha.K+trip@mail.co.in ", "a@b.io"]) expect(looksLikeEmail(ok)).toBe(true);
    for (const bad of ["", "asha", "asha@", "asha@gmail", "@gmail.com", "asha k@gmail.com", "asha@gmail..com", "asha@@gmail.com"]) expect(looksLikeEmail(bad)).toBe(false);
  });
  it("cleans what was typed", () => {
    expect(cleanEmail("  Asha@Example.COM ")).toBe("asha@example.com");
  });
  it("offers the usual slips back corrected, and nothing for a good address", () => {
    expect(emailTypoHint("Asha@gmial.com")).toBe("asha@gmail.com");
    expect(emailTypoHint("asha@gmail.con")).toBe("asha@gmail.com");
    expect(emailTypoHint("asha@yaho.com")).toBe("asha@yahoo.com");
    expect(emailTypoHint("asha@gmail.com")).toBeNull();
    expect(emailTypoHint("asha@himaltreks.com.np")).toBeNull();
    expect(emailTypoHint("asha")).toBeNull();
  });
});

describe("the return address", () => {
  it("is the site root, with the invite and where it was asked from", () => {
    expect(returnUrl({ origin: SITE })).toBe(`${SITE}/`);
    expect(returnUrl({ origin: `${SITE}/`, inviteCode: "orb-him42", fromApp: true })).toBe(`${SITE}/?join=ORB-HIM42&via=app`);
  });
  it("only comes back to pages that finish a sign-in", () => {
    expect(returnUrl({ origin: SITE, path: "/delete-account" })).toBe(`${SITE}/delete-account`);
    expect(returnUrl({ origin: SITE, path: "//evil.example" })).toBe(`${SITE}/`);
  });
  it("drops an invite code that isn't one", () => {
    expect(returnUrl({ origin: SITE, inviteCode: "x&mode=signIn" })).toBe(`${SITE}/`);
  });
});

describe("reading a sign-in link", () => {
  it("back on our page in a browser", () => {
    const link = parseEmailLink(`${SITE}/?join=ORB-HIM42&${FB}#join-ORB-HIM42`);
    expect(link).toMatchObject({ code: "CODE123", inviteCode: "ORB-HIM42", fromApp: false, test: false });
    expect(link?.href).toContain("oobCode=CODE123");
  });
  it("opened straight in the Android app (Firebase's own address, ours inside continueUrl)", () => {
    const back = returnUrl({ origin: SITE, inviteCode: "ORB-HIM42", fromApp: true });
    const link = parseEmailLink(`https://orbit-7ae96.firebaseapp.com/__/auth/action?apiKey=AIzaKEY&mode=signIn&oobCode=CODE123&continueUrl=${encodeURIComponent(back)}&lang=en`);
    expect(link).toMatchObject({ code: "CODE123", inviteCode: "ORB-HIM42", fromApp: true });
  });
  it("wrapped in Firebase's link for mobile apps", () => {
    const back = returnUrl({ origin: SITE, fromApp: true });
    const action = `https://orbit-7ae96.firebaseapp.com/__/auth/action?apiKey=AIzaKEY&mode=signIn&oobCode=CODE123&continueUrl=${encodeURIComponent(back)}&lang=en`;
    const link = parseEmailLink(`https://orbit-7ae96.firebaseapp.com/__/auth/links?link=${encodeURIComponent(action)}`);
    expect(link).toMatchObject({ code: "CODE123", inviteCode: null, fromApp: true });
  });
  it("handed over by 'Open in the Orbit app'", () => {
    expect(parseEmailLink(`com.minionlabs.orbit://signin?join=ORB-HIM42&via=app&${FB}`)).toMatchObject({ code: "CODE123", inviteCode: "ORB-HIM42", fromApp: true });
  });
  it("is null for every other address", () => {
    for (const url of [`${SITE}/`, `${SITE}/#join-ORB-HIM42`, `${SITE}/join/ORB-HIM42`, `${SITE}/?mode=resetPassword&oobCode=X&apiKey=K`, `${SITE}/?mode=signIn`, "com.minionlabs.orbit://join/ORB-HIM42", "not a url"]) {
      expect(parseEmailLink(url)).toBeNull();
    }
  });
  it("knows a test link from a real one", () => {
    expect(parseEmailLink(`http://localhost:3000/?apiKey=${TEST_API_KEY}&mode=signIn&oobCode=test-1`)?.test).toBe(true);
  });
});

describe("handing over to the Android app", () => {
  it("keeps the code, the invite and where it came from, under the app's own scheme", () => {
    const url = openInAppUrl(parseEmailLink(`${SITE}/?join=ORB-HIM42&via=app&${FB}`)!);
    expect(url.startsWith("intent://signin?")).toBe(true);
    expect(url.endsWith("#Intent;scheme=com.minionlabs.orbit;package=com.minionlabs.orbit;end")).toBe(true);
    // What the app receives reads as the same link
    const inApp = url.replace(/^intent:\/\//, "com.minionlabs.orbit://").replace(/#Intent.*$/, "");
    expect(parseEmailLink(inApp)).toMatchObject({ code: "CODE123", inviteCode: "ORB-HIM42", fromApp: true });
  });
});

describe("tidying the address bar", () => {
  it("takes out the sign-in words and keeps the rest", () => {
    expect(withoutLinkParams(`${SITE}/?join=ORB-HIM42&via=app&${FB}#join-ORB-HIM42`)).toBe("/#join-ORB-HIM42");
    expect(withoutLinkParams(`${SITE}/delete-account?${FB}&keep=1`)).toBe("/delete-account?keep=1");
  });
});

describe("sending again", () => {
  it("waits longer after each email", () => {
    expect([1, 2, 3, 4, 9].map(resendWaitSeconds)).toEqual([30, 60, 120, 300, 300]);
    expect(resendWaitSeconds(0)).toBe(30);
  });
  it("counts down to zero and stays there", () => {
    const sent = { sentAt: T0, sends: 1 };
    expect(resendLeft(sent, T0)).toBe(30);
    expect(resendLeft(sent, T0 + 12_400)).toBe(18);
    expect(resendLeft(sent, T0 + 30_000)).toBe(0);
    expect(resendLeft(sent, T0 + 3_600_000)).toBe(0);
  });
  it("never locks for longer than the wait when the phone's clock moves back", () => {
    expect(resendLeft({ sentAt: T0, sends: 2 }, T0 - 86_400_000)).toBe(60);
  });
  it("shows the wait as minutes and seconds", () => {
    expect(fmtWait(75)).toBe("1:15");
    expect(fmtWait(9)).toBe("0:09");
    expect(fmtWait(-3)).toBe("0:00");
  });
});

describe("the address remembered on this phone", () => {
  const p: PendingEmail = { email: "asha@example.com", sentAt: T0, sends: 1 };
  it("is good for a day", () => {
    expect(pendingStillGood(p, T0 + 60_000)).toBe(true);
    expect(pendingStillGood(p, T0 + PENDING_MAX_AGE_MS)).toBe(false);
    expect(pendingStillGood(null, T0)).toBe(false);
    expect(pendingStillGood({ email: "nope", sentAt: T0, sends: 1 }, T0)).toBe(false);
  });
  it("counts emails to the same address and starts again for another", () => {
    expect(nextPending(p, "Asha@example.com", T0 + 40_000, "ORB-HIM42")).toEqual({ email: "asha@example.com", sentAt: T0 + 40_000, sends: 2, inviteCode: "ORB-HIM42" });
    expect(nextPending(p, "asha@other.com", T0 + 40_000).sends).toBe(1);
    expect(nextPending(null, "asha@example.com", T0).sends).toBe(1);
  });
});

describe("what went wrong", () => {
  it("reads Firebase's codes", () => {
    expect(problemFromCode("auth/expired-action-code", "finish")).toBe("expired");
    expect(problemFromCode("auth/invalid-action-code", "finish")).toBe("used");
    expect(problemFromCode("auth/invalid-email", "send")).toBe("bad-email");
    expect(problemFromCode("auth/invalid-email", "finish")).toBe("wrong-email");
    expect(problemFromCode("auth/operation-not-allowed", "send")).toBe("not-on");
    expect(problemFromCode("auth/unauthorized-continue-uri", "send")).toBe("setup");
    expect(problemFromCode("auth/too-many-requests", "send")).toBe("too-many");
    expect(problemFromCode("auth/network-request-failed", "send")).toBe("offline");
    expect(problemFromCode(undefined, "send")).toBe("unknown");
  });
  it("has plain words for every problem", () => {
    const all: EmailProblem[] = ["bad-email", "wrong-email", "expired", "used", "offline", "too-many", "not-on", "setup", "disabled", "unknown"];
    for (const p of all) expect(problemText(p).length).toBeGreaterThan(10);
    expect(new Set(all.map(problemText)).size).toBe(all.length);
  });
});

describe("asking for a link", () => {
  const enter = (email: string): AskState => ({ step: "enter", email, problem: null });
  const pending: PendingEmail = { email: "asha@example.com", sentAt: T0, sends: 1 };

  it("starts on the form, or on 'check your email' when a link went out a moment ago", () => {
    expect(askStart(null, T0)).toEqual(enter(""));
    expect(askStart(pending, T0 + 5_000)).toEqual({ step: "sent", email: "asha@example.com", sentAt: T0, sends: 1, problem: null });
    expect(askStart(pending, T0 + PENDING_MAX_AGE_MS + 1)).toEqual(enter(""));
  });
  it("doesn't send to something that isn't an address", () => {
    expect(askReduce(enter("asha"), { type: "submit" })).toEqual({ step: "enter", email: "asha", problem: "bad-email" });
  });
  it("typing clears the problem", () => {
    expect(askReduce({ step: "enter", email: "asha", problem: "bad-email" }, { type: "typed", email: "asha@" })).toEqual(enter("asha@"));
  });
  it("sends, then says where it went", () => {
    const sending = askReduce(enter(" Asha@Example.com "), { type: "submit" });
    expect(sending).toEqual({ step: "sending", email: "asha@example.com", again: null });
    expect(askReduce(sending, { type: "sent", pending })).toEqual({ step: "sent", email: "asha@example.com", sentAt: T0, sends: 1, problem: null });
  });
  it("a failed first send goes back to the form with the reason and the address", () => {
    const sending = askReduce(enter("asha@example.com"), { type: "submit" });
    expect(askReduce(sending, { type: "failed", problem: "not-on" })).toEqual({ step: "enter", email: "asha@example.com", problem: "not-on" });
  });
  it("'Wrong address?' goes back to the form with the address ready to fix", () => {
    const sent = askStart(pending, T0);
    expect(askReduce(sent, { type: "wrongAddress" })).toEqual(enter("asha@example.com"));
  });
  it("won't send again before the wait is over", () => {
    const sent = askStart(pending, T0);
    expect(askReduce(sent, { type: "resend", now: T0 + 29_000 })).toBe(sent);
    expect(askReduce(sent, { type: "resend", now: T0 + 30_000 })).toEqual({ step: "sending", email: "asha@example.com", again: pending });
  });
  it("a resend that fails keeps 'check your email' and says why", () => {
    const sending = askReduce(askStart(pending, T0), { type: "resend", now: T0 + 31_000 });
    expect(askReduce(sending, { type: "failed", problem: "too-many" })).toEqual({ step: "sent", email: "asha@example.com", sentAt: T0, sends: 1, problem: "too-many" });
  });
  it("ignores events that don't belong to the step", () => {
    const sent = askStart(pending, T0);
    expect(askReduce(sent, { type: "submit" })).toBe(sent);
    expect(askReduce(sent, { type: "typed", email: "x" })).toBe(sent);
    expect(askReduce(enter("a@b.co"), { type: "sent", pending })).toEqual(enter("a@b.co"));
  });
});

describe("finishing with an opened link", () => {
  const link = parseEmailLink(`${SITE}/?${FB}`)!;
  const fromApp = parseEmailLink(`${SITE}/?via=app&${FB}`)!;
  const pending: PendingEmail = { email: "asha@example.com", sentAt: T0, sends: 1 };
  const browser = { native: false, android: false };
  const confirm = (email: string, problem: EmailProblem | null = null): FinishState => ({ step: "confirm", email, problem });

  it("same phone and browser: signs in without typing", () => {
    expect(finishStart(link, pending, browser, T0 + 60_000)).toEqual({ step: "finishing", email: "asha@example.com", saved: true });
  });
  it("another phone or browser: asks for the address again", () => {
    expect(finishStart(link, null, browser, T0)).toEqual(confirm(""));
    expect(finishStart(link, pending, browser, T0 + PENDING_MAX_AGE_MS + 1)).toEqual(confirm(""));
  });
  it("asked in the Android app, opened in an Android browser: offers the app first", () => {
    expect(finishStart(fromApp, null, { native: false, android: true }, T0)).toEqual({ step: "handoff" });
    // Inside the app, or on a computer, there is nothing to hand over to
    expect(finishStart(fromApp, pending, { native: true, android: true }, T0).step).toBe("finishing");
    expect(finishStart(fromApp, null, browser, T0).step).toBe("confirm");
  });
  it("'in this browser instead' carries on here", () => {
    expect(finishReduce({ step: "handoff" }, { type: "stayHere", pending: null, now: T0 })).toEqual(confirm(""));
  });
  it("the typed address is checked, cleaned and tried", () => {
    expect(finishReduce(confirm("asha"), { type: "submit" })).toEqual(confirm("asha", "bad-email"));
    expect(finishReduce(confirm(" Asha@Example.com"), { type: "submit" })).toEqual({ step: "finishing", email: "asha@example.com", saved: false });
  });
  it("success ends the flow", () => {
    expect(finishReduce({ step: "finishing", email: "a@b.co", saved: false }, { type: "finished" })).toEqual({ step: "done" });
  });
  it("an expired or used link needs a new one", () => {
    for (const problem of ["expired", "used"] as const) {
      expect(finishReduce({ step: "finishing", email: "a@b.co", saved: true }, { type: "failed", problem })).toEqual({ step: "failed", problem });
    }
  });
  it("a mistyped address can be fixed and tried again", () => {
    expect(finishReduce({ step: "finishing", email: "ashaa@example.com", saved: false }, { type: "failed", problem: "wrong-email" })).toEqual(confirm("ashaa@example.com", "wrong-email"));
  });
  it("a remembered address that doesn't fit the link just asks, without blaming a typo", () => {
    expect(finishReduce({ step: "finishing", email: "asha@example.com", saved: true }, { type: "failed", problem: "wrong-email" })).toEqual(confirm(""));
  });
  it("no internet keeps the address for another try", () => {
    expect(finishReduce({ step: "finishing", email: "asha@example.com", saved: true }, { type: "failed", problem: "offline" })).toEqual(confirm("asha@example.com", "offline"));
  });
});

describe("test links (device sign-in)", () => {
  const links = [{ code: "test-1", email: "asha@example.com", expiresAt: T0 + 900_000, used: false }];
  it("work once, for the address they were sent to, for a while", () => {
    expect(checkTestLink(links, "test-1", " Asha@Example.com", T0)).toBeNull();
    expect(checkTestLink(links, "test-1", "other@example.com", T0)).toBe("wrong-email");
    expect(checkTestLink(links, "test-1", "asha@example.com", T0 + 900_000)).toBe("expired");
    expect(checkTestLink([{ ...links[0], used: true }], "test-1", "asha@example.com", T0)).toBe("used");
    expect(checkTestLink(links, "test-2", "asha@example.com", T0)).toBe("used");
  });
});

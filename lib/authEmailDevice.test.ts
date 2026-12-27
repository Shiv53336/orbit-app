import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthService } from "./auth";
import { EmailLinkError, parseEmailLink } from "./authEmail";

/**
 * The device (test) provider's email link, end to end: what the screens run on when there is no Firebase.
 * It has to follow Firebase's rules, or screens tried with it would behave differently for real.
 */
let svc: AuthService;

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_PROVIDER", "device");
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    location: { origin: "http://localhost:3000" },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
  svc = (await import("./auth")).auth();
});

async function problemOf(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (e) {
    return e instanceof EmailLinkError ? e.problem : `other: ${String(e)}`;
  }
  return "none";
}

describe("email link with device sign-in", () => {
  it("hands back a link that reads as a sign-in link and carries the invite", async () => {
    const { testLink } = await svc.sendEmailLink("Mei.Tan@example.com", { inviteCode: "ORB-HIM42" });
    expect(parseEmailLink(testLink!)).toMatchObject({ inviteCode: "ORB-HIM42", fromApp: false, test: true });
    expect(testLink!.startsWith("http://localhost:3000/?join=ORB-HIM42&")).toBe(true);
  });

  it("comes back to the delete-account page when asked from there", async () => {
    const { testLink } = await svc.sendEmailLink("mei.tan@example.com", { path: "/delete-account" });
    expect(testLink!.startsWith("http://localhost:3000/delete-account?")).toBe(true);
  });

  it("won't send to something that isn't an address", async () => {
    expect(await problemOf(svc.sendEmailLink("mei"))).toBe("bad-email");
  });

  it("signs in once, only with the address the link was made for", async () => {
    const { testLink } = await svc.sendEmailLink("mei.tan@example.com");
    expect(await problemOf(svc.finishEmailLink(testLink!, "someone.else@example.com"))).toBe("wrong-email");
    expect(svc.current()).toBeNull();

    const user = await svc.finishEmailLink(testLink!, " Mei.Tan@Example.com ");
    expect(user).toMatchObject({ id: "u_mei_tan_example_com", email: "mei.tan@example.com", name: "Mei Tan" });
    expect(svc.current()?.id).toBe(user.id);

    await svc.signOut();
    expect(await problemOf(svc.finishEmailLink(testLink!, "mei.tan@example.com"))).toBe("used");
    expect(svc.current()).toBeNull();
  });

  it("is the same account as the device sign-in with that address (one account per email)", async () => {
    const byName = await svc.signIn("mei.tan@example.com");
    await svc.signOut();
    const { testLink } = await svc.sendEmailLink("mei.tan@example.com");
    const byLink = await svc.finishEmailLink(testLink!, "mei.tan@example.com");
    expect(byLink.id).toBe(byName.id);
    expect(byLink.createdAt).toBe(byName.createdAt);
    await svc.signOut();
  });

  it("refuses a link it never made", async () => {
    expect(await problemOf(svc.finishEmailLink("http://localhost:3000/?apiKey=orbit-test&mode=signIn&oobCode=test-nope", "mei.tan@example.com"))).toBe("used");
    expect(await problemOf(svc.finishEmailLink("http://localhost:3000/", "mei.tan@example.com"))).toBe("used");
  });
});

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * UI-4. The sign-in screen and the privacy policy both promise that Orbit has no ads. That is true today.
 * These tests keep it true: an ad SDK can't be added while either place still makes the promise, and the
 * two places can't drift apart. An ad-funded tier means changing both texts first (and the Play listing).
 */

const root = join(__dirname, "..");
const read = (path: string) => {
  try {
    return readFileSync(join(root, path), "utf8");
  } catch {
    return "";
  }
};

/** Names that only an advertising SDK or ad network brings in */
const AD_CODE = /admob|play-services-ads|google-mobile-ads|com\.google\.android\.gms\.ads|adsbygoogle|googlesyndication|doubleclick|applovin|unity-?ads|audience-network|ironsource/i;

function sources(dir: string, out: string[] = []): string[] {
  let names: string[] = [];
  try {
    names = readdirSync(join(root, dir));
  } catch {
    return out;
  }
  for (const name of names) {
    if (name === "node_modules" || name === "build" || name.startsWith(".")) continue;
    const path = `${dir}/${name}`;
    if (statSync(join(root, path)).isDirectory()) sources(path, out);
    else if (/\.(tsx?|json|gradle|xml|html)$/.test(name) && !name.endsWith("noAds.test.ts")) out.push(path);
  }
  return out;
}

const signIn = read("components/login/LoginFlow.tsx");
const policy = read("app/privacy/page.tsx");
const signInPromises = /\bno ads\b/i.test(signIn);
const policyPromises = /\bno ads\b/i.test(policy);

describe("the no-ads promise (UI-4)", () => {
  it("is made in both places or in neither", () => {
    expect(signIn).not.toBe("");
    expect(policy).not.toBe("");
    expect(signInPromises).toBe(policyPromises);
  });

  it("no advertising code is in the app while the promise stands", () => {
    if (!signInPromises && !policyPromises) return;
    const files = ["package.json", "functions/package.json", ...sources("app"), ...sources("components"), ...sources("lib"), ...sources("android/app/src/main"), "android/app/build.gradle", "android/build.gradle"];
    const withAds = files.filter((f) => AD_CODE.test(read(f)));
    // Change the sign-in line and the privacy policy first, then add the SDK
    expect(withAds).toEqual([]);
  });

  it("knows advertising code when it sees it", () => {
    expect(AD_CODE.test('implementation "com.google.android.gms:play-services-ads:23.0.0"')).toBe(true);
    expect(AD_CODE.test('"@capacitor-community/admob": "^6.0.0"')).toBe(true);
    expect(AD_CODE.test("Loads the roads for the day and uploads photos")).toBe(false);
  });
});

import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// The style guard (scripts/check-styles.mjs) runs with the unit tests, so CI fails on a
// retired colour or text size in components/ without a change to the workflow.
describe("style guard", () => {
  it("finds no new uses of retired colours, sizes or disabled looks", () => {
    let out = "";
    let failed = false;
    try {
      out = execFileSync(process.execPath, ["scripts/check-styles.mjs"], { encoding: "utf8" });
    } catch (e) {
      failed = true;
      out = String((e as { stderr?: string }).stderr ?? e);
    }
    expect(failed, out).toBe(false);
  });
});

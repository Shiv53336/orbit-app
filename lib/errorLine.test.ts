import { describe, expect, it } from "vitest";
import { errorLine } from "./analytics";

describe("an error as it is reported", () => {
  it("says where it came from, not only what it was", () => {
    const e = new TypeError("Cannot read properties of undefined (reading 'stops')");
    e.stack = [
      "TypeError: Cannot read properties of undefined (reading 'stops')",
      "    at liveStop (https://localhost/_next/static/chunks/app/page-8f3a.js?v=12:1:48211)",
      "    at ScheduleView (https://localhost/_next/static/chunks/app/page-8f3a.js:1:90112)",
      "    at renderWithHooks (https://localhost/_next/static/chunks/node_modules/react-dom/cjs/react-dom.production.js:1:5021)",
      "    at TripScreen (capacitor://localhost/_next/static/chunks/312-aa.js:2:771)",
    ].join("\n");
    expect(errorLine(e, "render")).toBe("render: TypeError: Cannot read properties of undefined (reading 'stops') | at liveStop (app/page-8f3a.js:1:48211) < ScheduleView (app/page-8f3a.js:1:90112) < TripScreen (312-aa.js:2:771)");
  });

  it("takes anything that was thrown, and never grows past what a report holds", () => {
    expect(errorLine("plain text")).toMatch(/^Error: plain text/);
    expect(errorLine({ message: "from an object" }, "notify:doc")).toMatch(/^notify:doc: Error: from an object/);
    expect(errorLine(new Error("x".repeat(5000))).length).toBe(1000);
    const bare = new Error("no stack");
    bare.stack = undefined;
    expect(errorLine(bare)).toBe("Error: no stack");
  });
});

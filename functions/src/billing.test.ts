import { describe, expect, it, vi } from "vitest";

vi.mock("firebase-functions/https", () => ({ onCall: (_o: unknown, fn: unknown) => fn, HttpsError: class extends Error {} }));
vi.mock("firebase-functions/pubsub", () => ({ onMessagePublished: (_o: unknown, fn: unknown) => fn }));
vi.mock("./db", () => ({ db: () => ({}) }));
vi.mock("./play", () => ({ playApi: {}, PlayError: class extends Error {} }));

const { tooOld } = await import("./billing");

describe("a Google Play notice that keeps failing", () => {
  const now = Date.parse("2027-01-10T12:00:00Z");
  it("is tried again for a few hours, then let go", () => {
    expect(tooOld("2027-01-10T11:59:00Z", now, 6 * 3_600_000)).toBe(false);
    expect(tooOld("2027-01-10T07:00:00Z", now, 6 * 3_600_000)).toBe(false);
    expect(tooOld("2027-01-10T05:59:00Z", now, 6 * 3_600_000)).toBe(true);
    expect(tooOld(undefined, now, 6 * 3_600_000)).toBe(false);
    expect(tooOld("not a time", now, 6 * 3_600_000)).toBe(false);
  });
});

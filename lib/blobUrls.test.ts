import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, Blob>();
vi.mock("./repo", () => ({ repo: () => ({ getBlob: async (key: string) => files.get(key) ?? null }) }));

const { forgetBlobUrl, loadUrl, readyUrl } = await import("./blobUrls");

describe("a file's URL is there at once the second time", () => {
  beforeEach(() => files.clear());

  it("is known without waiting once it has been loaded", async () => {
    files.set("cover", new Blob(["x"]));
    expect(readyUrl("cover")).toBeNull();
    const url = await loadUrl("cover");
    expect(url).toMatch(/^blob:/);
    expect(readyUrl("cover")).toBe(url);
  });

  it("is not known for a file that couldn't be had, and asks again", async () => {
    expect(await loadUrl("late")).toBeNull();
    expect(readyUrl("late")).toBeNull();
    files.set("late", new Blob(["x"]));
    expect(await loadUrl("late")).toBe(readyUrl("late"));
    expect(readyUrl("late")).not.toBeNull();
  });

  it("is forgotten with the file, also while it is still loading", async () => {
    files.set("gone", new Blob(["x"]));
    await loadUrl("gone");
    forgetBlobUrl("gone");
    expect(readyUrl("gone")).toBeNull();
    const p = loadUrl("gone");
    forgetBlobUrl("gone");
    await p;
    expect(readyUrl("gone")).toBeNull();
  });

  it("knows nothing without a key", () => {
    expect(readyUrl(null)).toBeNull();
    expect(readyUrl(undefined)).toBeNull();
  });
});

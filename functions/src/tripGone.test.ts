import { describe, expect, it, vi } from "vitest";
import { clearTrip } from "./tripGone";

describe("a deleted trip", () => {
  it("takes its files out of storage as well as its records", async () => {
    const deps = { deleteRecords: vi.fn(async () => {}), deleteFiles: vi.fn(async () => {}) };
    await clearTrip("mjk2abc9", deps);
    expect(deps.deleteRecords.mock.calls).toEqual([["mjk2abc9"]]);
    // The closing slash keeps it to this trip: "trips/mjk2abc9" alone would also match trips/mjk2abc9x/…
    expect(deps.deleteFiles.mock.calls).toEqual([["trips/mjk2abc9/"]]);
  });

  it("still removes the files when the records fail, and says what failed", async () => {
    const deps = { deleteRecords: vi.fn(async () => Promise.reject(new Error("db down"))), deleteFiles: vi.fn(async () => {}) };
    await expect(clearTrip("t1", deps)).rejects.toThrow(/t1 not fully cleared: db down/);
    expect(deps.deleteFiles).toHaveBeenCalledWith("trips/t1/");
  });

  it("refuses an id that could reach other trips' files", async () => {
    const deps = { deleteRecords: vi.fn(async () => {}), deleteFiles: vi.fn(async () => {}) };
    for (const bad of ["", "a/b", "../x", "a b", "*"]) await expect(clearTrip(bad, deps)).rejects.toThrow(/not safe/);
    expect(deps.deleteFiles).not.toHaveBeenCalled();
    expect(deps.deleteRecords).not.toHaveBeenCalled();
  });
});
